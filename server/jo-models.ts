import { usdToBudgetEur } from './ai-budget.js'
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

/* ---------- Free: OpenRouter, zero price and zero data retention only ---------- */

const OPENROUTER_URL = 'https://openrouter.ai/api/v1'
const MAX_FREE_MODELS = 3
type FreeEndpoint = { model: string; provider: string }
let catalog: { endpoints: FreeEndpoint[]; until: number } | null = null
let freeLocked = false

export function resetFreeState(): void {
  catalog = null
  freeLocked = false
}

export function freeConfigured(): boolean {
  return Boolean(env('OPENROUTER_API_KEY')) && !freeLocked
}

/**
 * Each row is one model at one provider. The request flag `zdr` also admits endpoints with
 * "safety retention" unless the account forbids it, so the strict choice is made here.
 */
function strictFreeEndpoint(raw: unknown): FreeEndpoint | null {
  const row = record(raw)
  const { discount: _discount, ...prices } = record(row.pricing)
  const parameters = Array.isArray(row.supported_parameters) ? row.supported_parameters : []
  const usable = typeof row.model_id === 'string'
    && typeof row.tag === 'string'
    && row.safety_retention === false
    && 'prompt' in prices && 'completion' in prices
    && Object.values(prices).every(price => Number(price) === 0)
    && Number(row.context_length) >= 16_000
    && Number(row.status ?? 0) >= 0
    && ['max_tokens', 'temperature'].every(name => parameters.includes(name))
  return usable ? { model: String(row.model_id), provider: String(row.tag) } : null
}

async function freeEndpoints(fetchImpl: typeof fetch): Promise<FreeEndpoint[]> {
  if (catalog && catalog.until > Date.now()) return catalog.endpoints
  const { status, payload } = await request(`${OPENROUTER_URL}/endpoints/zdr`, {
    headers: { Authorization: `Bearer ${env('OPENROUTER_API_KEY')}` },
  }, 10_000, fetchImpl)
  if (status !== 200) throw new SyncHttpError(502, 'Die Liste der Gratis-Modelle ist nicht erreichbar.')
  const available = (Array.isArray(payload.data) ? payload.data : []).map(strictFreeEndpoint).filter(item => item !== null)
  // JO_FREE_MODELS sets the order. It cannot add a model that costs money or keeps data.
  const wanted = env('JO_FREE_MODELS').split(',').map(id => id.trim()).filter(Boolean)
  const rank = (item: FreeEndpoint) => wanted.includes(item.model) ? wanted.indexOf(item.model) : wanted.length
  const endpoints = available.sort((left, right) => rank(left) - rank(right)).slice(0, MAX_FREE_MODELS)
  if (!endpoints.length) throw new SyncHttpError(503, 'Zurzeit gibt es kein passendes Gratis-Modell ohne Datenspeicherung.')
  catalog = { endpoints, until: Date.now() + 3_600_000 }
  return endpoints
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
  return `Das Gratis-Modell hat keine Antwort geliefert.${suffix}`
}

async function askFreeEndpoint(endpoint: FreeEndpoint, messages: JoMessage[], fetchImpl: typeof fetch): Promise<{ content: string; model: string }> {
  const { status, payload } = await request(`${OPENROUTER_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env('OPENROUTER_API_KEY')}` },
    body: JSON.stringify({
      model: endpoint.model,
      messages,
      max_tokens: 4_000,
      reasoning: { effort: 'low' },
      provider: {
        only: [endpoint.provider],
        allow_fallbacks: false,
        data_collection: 'deny',
        zdr: true,
        max_price: { prompt: 0, completion: 0, request: 0 },
      },
    }),
  }, 60_000, fetchImpl)
  if (Number(record(payload.usage).cost ?? 0) > 0) {
    freeLocked = true
    throw new SyncHttpError(502, 'Der Gratis-Anbieter hat Kosten gemeldet. Der Weg ist gesperrt.')
  }
  if (status === 404) {
    catalog = null
    throw new SyncHttpError(503, 'Zurzeit gibt es kein passendes Gratis-Modell ohne Datenspeicherung.')
  }
  const content = contentOf(payload)
  if (status !== 200) throw new SyncHttpError(status === 429 ? 429 : 502, freeRefusal(status, payload))
  // Some providers report their refusal inside a successful response.
  if (!content) throw new SyncHttpError(502, freeRefusal(Number(record(payload.error).code) || 200, payload))
  return { content, model: typeof payload.model === 'string' ? payload.model : endpoint.model }
}

export async function askFree(messages: JoMessage[], fetchImpl: typeof fetch = fetch): Promise<{ content: string; model: string }> {
  if (!freeConfigured()) throw new SyncHttpError(503, 'Kein Gratis-Modell eingerichtet.')
  let failure: unknown
  for (const endpoint of await freeEndpoints(fetchImpl)) {
    try {
      return await askFreeEndpoint(endpoint, messages, fetchImpl)
    } catch (error) {
      failure = error
      // After a timeout the user has waited long enough. A reported cost locks the route.
      if (freeLocked || (error instanceof SyncHttpError && error.status === 504)) break
    }
  }
  throw failure
}

/* ---------- Paid: only after a confirmation, always inside the monthly budget ---------- */

const OPENAI_URL = 'https://api.openai.com/v1/chat/completions'
/** OpenAI price list, checked 2026-12-26. Change model and prices together. */
export const PAID_MODEL = { id: 'gpt-6-luna', inputUsdPerMTok: 0.1, outputUsdPerMTok: 0.5 } as const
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

export async function askPaid(messages: JoMessage[], roomId: string, fetchImpl: typeof fetch = fetch): Promise<{ content: string; model: string; costEur: number }> {
  if (!paidConfigured()) throw new SyncHttpError(503, 'Kein bezahltes Modell eingerichtet.')
  const bytes = messages.reduce((sum, message) => sum + Buffer.byteLength(message.content) + 16, 0)
  if (bytes > PAID_MAX_INPUT_BYTES) throw new SyncHttpError(413, 'Die Frage ist mit ihrem Kontext zu lang.')
  return withReservation({
    ctx: { roomId, step: 'jo', kind: 'interactive' },
    provider: 'openai',
    model: PAID_MODEL.id,
    estimatedUsd: paidUsd(PAID_MAX_INPUT_BYTES, PAID_MAX_OUTPUT),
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
