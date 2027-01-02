import { stepSpendEur, usdToBudgetEur } from './ai-budget.js'
import { withReservation } from './ai-provider.js'
import { SyncHttpError } from './http-error.js'

export type JoMessage = { role: 'system' | 'user' | 'assistant'; content: string }
export type Assessment = {
  available: boolean
  difficulty: 'simple' | 'medium' | 'hard'
  need: 'lifeos' | 'general' | 'lookup'
}

function env(name: string): string {
  return process.env[name]?.trim().replace(/^['"]|['"]$/g, '').trim() ?? ''
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
}

async function request(url: string, init: RequestInit, timeoutMs: number, fetchImpl: typeof fetch): Promise<{ status: number; payload: Record<string, unknown> }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(url, { ...init, signal: controller.signal })
    const payload = record(await response.json().catch(error => {
      if (controller.signal.aborted) throw error
      return {}
    }))
    return { status: response.status, payload }
  } catch (error) {
    throw new SyncHttpError(504, error instanceof Error && error.name === 'AbortError'
      ? 'Das Modell hat zu lange gebraucht.'
      : 'Das Modell ist gerade nicht erreichbar.')
  } finally {
    clearTimeout(timer)
  }
}

function contentOf(payload: Record<string, unknown>): string {
  const choices = Array.isArray(payload.choices) ? payload.choices : []
  const content = record(record(choices[0]).message).content
  return typeof content === 'string' ? content.trim() : ''
}

/* ---------- Jev: judges the question, never sees LifeOS entries ---------- */

const JEV_URL = 'https://api.typesafe.ai/v1/systemone'

export async function assessQuestion(question: string, fetchImpl: typeof fetch = fetch): Promise<Assessment> {
  const fallback: Assessment = { available: false, difficulty: 'medium', need: 'lifeos' }
  const apiKey = env('TYPESAFE_API_KEY') || env('JEV_API_KEY')
  if (!apiKey || ['0', 'false', 'off', 'no'].includes(env('JEV_ENABLED').toLowerCase())) return fallback
  try {
    const { status, payload } = await request(env('JEV_API_URL') || JEV_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: env('JEV_MODEL') || 'jev-latest',
        state: { question },
        questions: {
          difficulty: {
            type: 'choice',
            instructions: 'How much reasoning does a good answer to this question need?',
            criteria: {
              simple: 'A fact, a definition or a short rewrite',
              medium: 'A summary, comparison or explanation',
              hard: 'Multi-step reasoning, planning, trade-offs or code',
            },
          },
          need: {
            type: 'choice',
            instructions: 'What does the user want answered?',
            criteria: {
              lifeos: "Needs the user's own saved notes, projects or decisions",
              general: "General knowledge that does not depend on the user's own notes",
              lookup: 'Only wants to find, open or show a saved entry',
            },
          },
        },
      }),
    }, 4_000, fetchImpl)
    if (status !== 200) return fallback
    const answers = record(payload.answers)
    const difficulty = record(answers.difficulty).choice
    const need = record(answers.need)
    if (difficulty !== 'simple' && difficulty !== 'medium' && difficulty !== 'hard') return fallback
    const sure = Number(need.confidence ?? 0) >= 0.6
    return {
      available: true,
      difficulty,
      need: sure && (need.choice === 'general' || need.choice === 'lookup') ? need.choice : 'lifeos',
    }
  } catch {
    return fallback
  }
}

const HARD = /\b(?:plan\w*|strateg\w*|konzept\w*|vergleich\w*|analys\w*|bewert\w*|abwäg\w*|wäge|prüf\w*|entscheid\w*|widerleg\w*|gegenargument\w*|architektur|algorithm\w*|code|debug\w*|warum|wieso|weshalb|idee|deep dive)(?![\p{L}])/iu
const SIMPLE = /^(?:was (?:ist|sind|heißt|bedeutet)|wer (?:ist|war)|wann|wo (?:ist|liegt)|wie (?:viel|viele|hoch|groß|lange|heißt)|übersetze?|formulier\w*|korrigier\w*)(?![\p{L}])/iu

/** The same judgement without sending anything away. The only one for private questions. */
export function judgeLocally(question: string): Assessment['difficulty'] {
  const text = question.trim()
  if (text.length > 400 || HARD.test(text)) return 'hard'
  return text.length <= 90 && SIMPLE.test(text) ? 'simple' : 'medium'
}

/* ---------- Free: OpenRouter, zero price and no training on the data ---------- */

const OPENROUTER_URL = 'https://openrouter.ai/api/v1'
const MAX_FREE_MODELS = 6
/** Strict zero retention first, then general models that write good German. Others follow. */
const PREFERRED_FREE = [
  'z-ai/glm-5.3:free', 'google/gemma-4-31b-it:free', 'prime-intellect/intellect-4:free', 'google/gemma-4-26b-a4b-it:free',
  'particle-ai/particle-1:free', 'nvidia/nemotron-3.5-super-vl:free', 'nvidia/nemotron-3.5-lightning:free',
]
let catalog: { ids: string[]; until: number } | null = null
let freeLocked = false

export function resetFreeState(): void {
  catalog = null
  freeLocked = false
}

export function freeConfigured(): boolean {
  return Boolean(env('OPENROUTER_API_KEY')) && !freeLocked
}

function isFreeTextModel(raw: unknown): boolean {
  const row = record(raw)
  const { discount: _discount, ...prices } = record(row.pricing)
  const modalities = record(row.architecture).output_modalities
  const parameters = Array.isArray(row.supported_parameters) ? row.supported_parameters : []
  return typeof row.id === 'string'
    && 'prompt' in prices && 'completion' in prices
    && Object.values(prices).every(price => Number(price) === 0)
    && Number(row.context_length) >= 16_000
    && Array.isArray(modalities) && modalities.length === 1 && modalities[0] === 'text'
    && ['max_tokens', 'temperature'].every(name => parameters.includes(name))
}

/**
 * `zdr=true` lists models without routine storage and models with "safety retention": the provider may
 * keep text to detect abuse, but not train on it. The owner allowed the second group on 2026-12-26.
 * Requests therefore send `data_collection: deny` (no training) and not `zdr`, which can block that group.
 */
async function freeModels(fetchImpl: typeof fetch): Promise<string[]> {
  if (catalog && catalog.until > Date.now()) return catalog.ids
  const { status, payload } = await request(`${OPENROUTER_URL}/models?zdr=true`, {
    headers: { Authorization: `Bearer ${env('OPENROUTER_API_KEY')}` },
  }, 10_000, fetchImpl)
  if (status !== 200) throw new SyncHttpError(502, 'Die Liste der Gratis-Modelle ist nicht erreichbar.')
  const available = (Array.isArray(payload.data) ? payload.data : []).filter(isFreeTextModel).map(row => String(record(row).id))
  // JO_FREE_MODELS sets the order. It cannot add a model that costs money or trains on data.
  const wanted = [...env('JO_FREE_MODELS').split(',').map(id => id.trim()), ...PREFERRED_FREE].filter(id => available.includes(id))
  const ids = [...new Set([...wanted, ...available])].slice(0, MAX_FREE_MODELS)
  if (!ids.length) throw new SyncHttpError(503, 'Zurzeit gibt es kein passendes Gratis-Modell.')
  catalog = { ids, until: Date.now() + 3_600_000 }
  return ids
}

/** Says who refused, because the remedies differ. Only fixed codes are shown, never provider text. */
function freeRefusal(status: number, payload: Record<string, unknown>): string {
  const metadata = record(record(payload.error).metadata)
  const code = [metadata.limit_source, metadata.error_type].find(value => typeof value === 'string' && /^[a-z_]{1,60}$/.test(value))
  const suffix = ` (${[status, code].filter(Boolean).join(', ')})`
  if (status === 402) return `Das OpenRouter-Konto hat kein Guthaben.${suffix}`
  if (status === 401 || status === 403) return `OpenRouter lehnt den Schlüssel ab.${suffix}`
  if (status === 429 && String(metadata.limit_source ?? '').startsWith('openrouter_')) return `Das Limit deines OpenRouter-Kontos ist erreicht.${suffix}`
  if (status === 429) return `Das Gratis-Modell ist gerade überlastet oder das Kontingent aufgebraucht.${suffix}`
  if (status === 404) {
    // Written by OpenRouter's router before any model runs, so it names a setting and not the question.
    const message = String(record(payload.error).message ?? '').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 160)
    return `OpenRouter findet keinen erlaubten Anbieter.${suffix}${message && ` ${message}`}`
  }
  return `Das Gratis-Modell hat keine Antwort geliefert.${suffix}`
}

async function askFreeModel(model: string, messages: JoMessage[], fetchImpl: typeof fetch): Promise<{ content: string; model: string }> {
  const { status, payload } = await request(`${OPENROUTER_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env('OPENROUTER_API_KEY')}` },
    body: JSON.stringify({
      model,
      messages,
      max_tokens: 4_000,
      reasoning: { effort: 'low' },
      provider: {
        data_collection: 'deny',
        max_price: { prompt: 0, completion: 0, request: 0 },
      },
    }),
  }, 60_000, fetchImpl)
  if (Number(record(payload.usage).cost ?? 0) > 0) {
    freeLocked = true
    throw new SyncHttpError(502, 'Der Gratis-Anbieter hat Kosten gemeldet. Der Weg ist gesperrt.')
  }
  const content = contentOf(payload)
  if (status !== 200) throw new SyncHttpError(status === 429 ? 429 : 502, freeRefusal(status, payload))
  // Some providers report their refusal inside a successful response.
  if (!content) throw new SyncHttpError(502, freeRefusal(Number(record(payload.error).code) || 200, payload))
  return { content, model: typeof payload.model === 'string' ? payload.model : model }
}

export async function askFree(messages: JoMessage[], fetchImpl: typeof fetch = fetch): Promise<{ content: string; model: string }> {
  if (!freeConfigured()) throw new SyncHttpError(503, 'Kein Gratis-Modell eingerichtet.')
  const refusals: string[] = []
  let status = 503
  const started = Date.now()
  for (const model of [...await freeModels(fetchImpl)]) {
    if (Date.now() - started > 30_000) break
    try {
      return await askFreeModel(model, messages, fetchImpl)
    } catch (error) {
      if (!(error instanceof SyncHttpError)) throw error
      refusals.push(`${model.split('/').at(-1)?.replace(/:free$/, '')}: ${error.message}`)
      status = error.status
      // Ask a busy model last until the list is loaded again.
      if (catalog) catalog.ids = [...catalog.ids.filter(id => id !== model), model]
      // After a timeout the user has waited long enough. A reported cost locks the route.
      if (freeLocked) throw error
      if (status === 504) break
    }
  }
  // One line per different reason keeps the notice short and still shows every cause.
  const reasons = [...new Map(refusals.map(line => [line.slice(line.indexOf(': ')), line])).values()]
  console.warn('[jo] free models refused:', refusals.join(' | '))
  throw new SyncHttpError(status, `Kein Gratis-Modell hat geantwortet. ${reasons.join(' ')}`)
}

/* ---------- Paid: never while the free switch is on, always inside the monthly limit ---------- */

const OPENAI_URL = 'https://api.openai.com/v1/chat/completions'
/** OpenAI price list, checked 2026-12-26. Change model and prices together. */
export const PAID_MODEL = { id: 'gpt-6-luna', inputUsdPerMTok: 0.1, outputUsdPerMTok: 0.5 } as const
/** Covers automatic and confirmed answers together. Set by the owner on 2026-12-26. */
export const PAID_MONTHLY_EUR = 2
const PAID_MAX_OUTPUT = 4_000
const PAID_MAX_INPUT_BYTES = 40_000

function paidUsd(inputTokens: number, outputTokens: number): number {
  return (inputTokens * PAID_MODEL.inputUsdPerMTok + outputTokens * PAID_MODEL.outputUsdPerMTok) / 1_000_000
}

export function paidConfigured(): boolean {
  return Boolean(env('OPENAI_API_KEY'))
}

/** Upper bound shown before the confirmation. A token is at least one byte. */
export function paidCeilingEur(): number {
  return usdToBudgetEur(paidUsd(PAID_MAX_INPUT_BYTES, PAID_MAX_OUTPUT))
}

export function paidSpentEur(): Promise<number> {
  return stepSpendEur('jo')
}

export async function askPaid(messages: JoMessage[], roomId: string, fetchImpl: typeof fetch = fetch): Promise<{ content: string; model: string; costEur: number }> {
  if (!paidConfigured()) throw new SyncHttpError(503, 'Kein bezahltes Modell eingerichtet.')
  const bytes = messages.reduce((sum, message) => sum + Buffer.byteLength(message.content) + 16, 0)
  if (bytes > PAID_MAX_INPUT_BYTES) throw new SyncHttpError(413, 'Die Frage ist mit ihrem Kontext zu lang.')
  return withReservation({
    ctx: { roomId, step: 'jo', kind: 'interactive' },
    provider: 'openai',
    model: PAID_MODEL.id,
    estimatedUsd: paidUsd(PAID_MAX_INPUT_BYTES, PAID_MAX_OUTPUT),
    stepLimitEur: PAID_MONTHLY_EUR,
    inputTokens: bytes,
    outputTokens: PAID_MAX_OUTPUT,
    run: async () => {
      const { status, payload } = await request(OPENAI_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env('OPENAI_API_KEY')}` },
        body: JSON.stringify({ model: PAID_MODEL.id, messages, max_completion_tokens: PAID_MAX_OUTPUT, store: false }),
      }, 90_000, fetchImpl)
      if (status === 429) throw new SyncHttpError(429, 'OpenAI nimmt gerade keine weiteren Anfragen an.')
      if (status !== 200) throw new SyncHttpError(502, 'OpenAI hat die Anfrage abgelehnt.')
      const usage = record(payload.usage)
      const inputTokens = Number(usage.prompt_tokens) || bytes
      const outputTokens = Number(usage.completion_tokens) || PAID_MAX_OUTPUT
      const actualUsd = paidUsd(inputTokens, outputTokens)
      // A paid but empty answer still has to be booked, so it is reported by the caller.
      return {
        value: { content: contentOf(payload), model: PAID_MODEL.id, costEur: usdToBudgetEur(actualUsd) },
        actualUsd,
        requestId: typeof payload.id === 'string' ? payload.id : null,
        inputTokens,
        outputTokens,
      }
    },
  })
}

/* ---------- Claude: the official API with a key of its own, never the sign-in of Claude Code on the host ---------- */

const CLAUDE_URL = 'https://api.anthropic.com/v1/messages'
/** Anthropic price list, checked 2027-01-02. Haiku costs more above 100,000 tokens, which the input limit keeps out of reach. Change model and prices together. */
export const CLAUDE_MODELS = {
  quick: { id: 'claude-haiku-5-5', inputUsdPerMTok: 0.1, outputUsdPerMTok: 0.5, effort: 'low', maxOutput: 4_000 },
  hard: { id: 'claude-sonnet-5-6', inputUsdPerMTok: 2, outputUsdPerMTok: 10, effort: 'medium', maxOutput: 6_000 },
} as const

export function claudeConfigured(): boolean {
  return Boolean(env('ANTHROPIC_API_KEY'))
}

/** Shares the monthly limit of the other paid answers, so a key can never cost more than the owner allowed. */
export async function askClaude(messages: JoMessage[], roomId: string, difficulty: Assessment['difficulty'], fetchImpl: typeof fetch = fetch): Promise<{ content: string; model: string; costEur: number }> {
  if (!claudeConfigured()) throw new SyncHttpError(503, 'Claude ist nicht eingerichtet.')
  const model = CLAUDE_MODELS[difficulty === 'hard' ? 'hard' : 'quick']
  const usd = (input: number, output: number) => (input * model.inputUsdPerMTok + output * model.outputUsdPerMTok) / 1_000_000
  const bytes = messages.reduce((sum, message) => sum + Buffer.byteLength(message.content) + 16, 0)
  if (bytes > PAID_MAX_INPUT_BYTES) throw new SyncHttpError(413, 'Die Frage ist mit ihrem Kontext zu lang.')
  return withReservation({
    ctx: { roomId, step: 'jo', kind: 'interactive' },
    provider: 'anthropic', model: model.id, estimatedUsd: usd(PAID_MAX_INPUT_BYTES, model.maxOutput), stepLimitEur: PAID_MONTHLY_EUR,
    inputTokens: bytes, outputTokens: model.maxOutput,
    run: async () => {
      const { status, payload } = await request(CLAUDE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': env('ANTHROPIC_API_KEY'), 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({
          model: model.id, max_tokens: model.maxOutput, output_config: { effort: model.effort },
          system: messages.filter(message => message.role === 'system').map(message => message.content).join('\n'),
          messages: messages.filter(message => message.role !== 'system'),
        }),
      }, 120_000, fetchImpl)
      if (status === 429) throw new SyncHttpError(429, 'Claude nimmt gerade keine weiteren Fragen an.')
      if (status === 401 || status === 403) throw new SyncHttpError(502, 'Claude nimmt den Schlüssel nicht an.')
      if (status !== 200) {
        // Only this one known reason is told apart. Text of the provider never reaches the chat.
        const empty = String(record(payload.error).message ?? '').toLowerCase().includes('credit balance')
        throw new SyncHttpError(502, empty ? 'Das Claude-API-Guthaben ist aufgebraucht.' : 'Claude hat die Anfrage abgelehnt.')
      }
      const usage = record(payload.usage)
      const inputTokens = Number(usage.input_tokens) || bytes
      const outputTokens = Number(usage.output_tokens) || model.maxOutput
      const actualUsd = usd(inputTokens, outputTokens)
      const text = (Array.isArray(payload.content) ? payload.content : []).map(record).filter(part => part.type === 'text').map(part => String(part.text ?? '')).join('').trim()
      // A paid answer without text is booked all the same, so it is an answer here and no error.
      const content = payload.stop_reason === 'refusal' ? text || 'Claude möchte darauf nicht antworten.'
        : payload.stop_reason === 'max_tokens' && text ? `${text}\n\n(Gekürzt, die Antwort war zu lang.)` : text || 'Claude hat keinen Text geliefert.'
      return { value: { content, model: model.id, costEur: usdToBudgetEur(actualUsd) }, actualUsd, requestId: typeof payload.id === 'string' ? payload.id : null, inputTokens, outputTokens }
    },
  })
}

/** Explicit Venice selection only: no web, tools, stored knowledge or conversation history. */
export const VENICE_MODEL = { id: 'mistral-5-nano', inputUsdPerMTok: 0.042, outputUsdPerMTok: 0.12 } as const
const VENICE_URL = 'https://api.venice.ai/api/v1/chat/completions'
const VENICE_MAX_OUTPUT = 1024
// Includes a conservative allowance for provider-side prompt framing.
const VENICE_RESERVED_INPUT = 32000
const veniceUsd = (input: number, output: number) => (input * VENICE_MODEL.inputUsdPerMTok + output * VENICE_MODEL.outputUsdPerMTok) / 1_000_000
export function veniceConfigured(): boolean { return Boolean(env('VENICE_API_KEY')) }
export function veniceCeilingEur(): number { return usdToBudgetEur(veniceUsd(VENICE_RESERVED_INPUT, VENICE_MAX_OUTPUT)) }
export async function askVenice(question: string, roomId: string, fetchImpl: typeof fetch = fetch, styleInstruction?: string): Promise<{ content: string; model: string; costEur: number }> {
  if (!veniceConfigured()) throw new SyncHttpError(503, 'Venice ist nicht eingerichtet.')
  if (Buffer.byteLength(question) > 8000) throw new SyncHttpError(413, 'Die Frage ist zu lang.')
  const estimatedUsd = veniceUsd(VENICE_RESERVED_INPUT, VENICE_MAX_OUTPUT)
  return withReservation({
    ctx: { roomId, step: 'jo', kind: 'interactive' },
    provider: 'venice', model: VENICE_MODEL.id, estimatedUsd, stepLimitEur: PAID_MONTHLY_EUR,
    inputTokens: VENICE_RESERVED_INPUT, outputTokens: VENICE_MAX_OUTPUT,
    run: async () => {
      const { status, payload } = await request(VENICE_URL, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env('VENICE_API_KEY')}` },
        body: JSON.stringify({ model: VENICE_MODEL.id, messages: [...(styleInstruction ? [{ role: 'system', content: styleInstruction }] : []), { role: 'user', content: question }],
          max_completion_tokens: VENICE_MAX_OUTPUT, reasoning_effort: 'low', venice_parameters: { enable_web_search: 'off' } }),
      }, 45000, fetchImpl)
      if (status === 429) throw new SyncHttpError(429, 'Venice ist gerade ausgelastet.')
      if (status !== 200) throw new SyncHttpError(502, 'Venice hat die Anfrage abgelehnt.')
      const usage = record(payload.usage)
      const inputTokens = Number(usage.prompt_tokens) || VENICE_RESERVED_INPUT
      const outputTokens = Number(usage.completion_tokens) || VENICE_MAX_OUTPUT
      const actualUsd = veniceUsd(inputTokens, outputTokens)
      return { value: { content: contentOf(payload), model: VENICE_MODEL.id, costEur: usdToBudgetEur(actualUsd) },
        actualUsd, inputTokens, outputTokens, requestId: typeof payload.id === 'string' ? payload.id : null }
    },
  })
}

/** Explicit Abliteration selection only: no web, tools, stored knowledge or conversation history. */
export const ABLITERATION_MODEL = { id: 'arlen-1', inputUsdPerMTok: 3, outputUsdPerMTok: 10 } as const
const ABLITERATION_URL = 'https://api.abliteration.ai/v1/chat/completions'
const ABLITERATION_MAX_OUTPUT = 1024
// Conservative reservation: the question is capped at 8 KB, far below these tokens.
const ABLITERATION_RESERVED_INPUT = 8000
const abliterationUsd = (input: number, output: number) => (input * ABLITERATION_MODEL.inputUsdPerMTok + output * ABLITERATION_MODEL.outputUsdPerMTok) / 1_000_000
export function abliterationConfigured(): boolean { return Boolean(env('ABLITERATION_API_KEY')) }
export function abliterationCeilingEur(): number { return usdToBudgetEur(abliterationUsd(ABLITERATION_RESERVED_INPUT, ABLITERATION_MAX_OUTPUT)) }
export async function askAbliteration(question: string, roomId: string, fetchImpl: typeof fetch = fetch, styleInstruction?: string): Promise<{ content: string; model: string; costEur: number }> {
  if (!abliterationConfigured()) throw new SyncHttpError(503, 'Abliteration ist nicht eingerichtet.')
  if (Buffer.byteLength(question) > 8000) throw new SyncHttpError(413, 'Die Frage ist zu lang.')
  const estimatedUsd = abliterationUsd(ABLITERATION_RESERVED_INPUT, ABLITERATION_MAX_OUTPUT)
  return withReservation({
    ctx: { roomId, step: 'jo', kind: 'interactive' },
    provider: 'abliteration', model: ABLITERATION_MODEL.id, estimatedUsd, stepLimitEur: PAID_MONTHLY_EUR,
    inputTokens: ABLITERATION_RESERVED_INPUT, outputTokens: ABLITERATION_MAX_OUTPUT,
    run: async () => {
      const { status, payload } = await request(ABLITERATION_URL, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env('ABLITERATION_API_KEY')}` },
        body: JSON.stringify({ model: ABLITERATION_MODEL.id, messages: [...(styleInstruction ? [{ role: 'system', content: styleInstruction }] : []), { role: 'user', content: question }],
          max_tokens: ABLITERATION_MAX_OUTPUT, reasoning_effort: 'low' }),
      }, 45000, fetchImpl)
      if (status === 429) throw new SyncHttpError(429, 'Abliteration ist gerade ausgelastet.')
      if (status !== 200) throw new SyncHttpError(502, 'Abliteration hat die Anfrage abgelehnt.')
      const usage = record(payload.usage)
      const inputTokens = Number(usage.prompt_tokens) || ABLITERATION_RESERVED_INPUT
      const outputTokens = Number(usage.completion_tokens) || ABLITERATION_MAX_OUTPUT
      const actualUsd = abliterationUsd(inputTokens, outputTokens)
      return { value: { content: contentOf(payload), model: typeof payload.model === 'string' ? payload.model : ABLITERATION_MODEL.id, costEur: usdToBudgetEur(actualUsd) },
        actualUsd, inputTokens, outputTokens, requestId: typeof payload.id === 'string' ? payload.id : null }
    },
  })
}
