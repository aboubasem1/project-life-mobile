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
  const pricing = record(row.pricing)
  const modalities = record(row.architecture).output_modalities
  return typeof row.id === 'string'
    && Number(pricing.prompt ?? NaN) === 0
    && Number(pricing.completion ?? NaN) === 0
    && Number(pricing.request ?? 0) === 0
    && Number(row.context_length) >= 16_000
    && Array.isArray(modalities) && modalities.length === 1 && modalities[0] === 'text'
}

async function freeModels(fetchImpl: typeof fetch): Promise<string[]> {
  if (catalog && catalog.until > Date.now()) return catalog.ids
  const { status, payload } = await request(`${OPENROUTER_URL}/models?zdr=true`, {
    headers: { Authorization: `Bearer ${env('OPENROUTER_API_KEY')}` },
  }, 10_000, fetchImpl)
  if (status !== 200) throw new SyncHttpError(502, 'Die Liste der Gratis-Modelle ist nicht erreichbar.')
  const available = (Array.isArray(payload.data) ? payload.data : []).filter(isFreeTextModel).map(row => String(record(row).id))
  // JO_FREE_MODELS sets the order. It cannot add a model that costs money or keeps data.
  const preferred = env('JO_FREE_MODELS').split(',').map(id => id.trim()).filter(id => available.includes(id))
  const ids = [...new Set([...preferred, ...available])].slice(0, MAX_FREE_MODELS)
  if (!ids.length) throw new SyncHttpError(503, 'Zurzeit gibt es kein passendes Gratis-Modell ohne Datenspeicherung.')
  catalog = { ids, until: Date.now() + 3_600_000 }
  return ids
}

export async function askFree(messages: JoMessage[], fetchImpl: typeof fetch = fetch): Promise<{ content: string; model: string }> {
  if (!freeConfigured()) throw new SyncHttpError(503, 'Kein Gratis-Modell eingerichtet.')
  const models = await freeModels(fetchImpl)
  const { status, payload } = await request(`${OPENROUTER_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env('OPENROUTER_API_KEY')}` },
    body: JSON.stringify({
      models,
      messages,
      max_tokens: 2_000,
      provider: { data_collection: 'deny', zdr: true, max_price: { prompt: 0, completion: 0, request: 0 } },
    }),
  }, 60_000, fetchImpl)
  if (Number(record(payload.usage).cost ?? 0) > 0) {
    freeLocked = true
    throw new SyncHttpError(502, 'Der Gratis-Anbieter hat Kosten gemeldet. Der Weg ist gesperrt.')
  }
  if (status === 429 || status === 402) throw new SyncHttpError(429, 'Das Gratis-Kontingent ist gerade aufgebraucht.')
  if (status === 404) {
    catalog = null
    throw new SyncHttpError(503, 'Zurzeit gibt es kein passendes Gratis-Modell ohne Datenspeicherung.')
  }
  const content = contentOf(payload)
  if (status !== 200 || !content) throw new SyncHttpError(502, 'Das Gratis-Modell hat keine Antwort geliefert.')
  return { content, model: typeof payload.model === 'string' ? payload.model : models[0] }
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
