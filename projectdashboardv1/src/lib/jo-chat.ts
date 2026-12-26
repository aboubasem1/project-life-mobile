import type { Subscription } from './chatgpt'
import { loadSyncCredentials } from './deviceSync'

export type JoSource = { id: string; title: string; snippet: string; date: string }
export type JoTurn = {
  id: string
  parentId: string | null
  question: string
  answer: string
  status: 'pending' | 'done'
  route: 'sources' | 'free' | 'subscription' | 'paid'
  model: string | null
  costEur: number
  private: boolean
  inherited: boolean
  sources: JoSource[]
  notice: string | null
  createdAt: string
}
export type JoState = {
  freeOnly: boolean
  freeReady: boolean
  paid: { ready: boolean; maxEur: number; model: string; monthEur: number; monthLimitEur: number }
  venice?: { ready: boolean; model: string; maxEur: number }
  subscription: Subscription
  turns: JoTurn[]
}

export function joChatPaired(): boolean {
  return Boolean(loadSyncCredentials())
}

async function call(path: string, method = 'GET', body?: unknown): Promise<JoState> {
  const credentials = loadSyncCredentials()
  if (!credentials) throw new Error('Dieses Gerät ist noch nicht gekoppelt.')
  let response: Response
  try {
    response = await fetch(`/api/jo${path}`, {
      method,
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${credentials.deviceToken}`,
        'X-Life-Os-Room': credentials.roomId,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new Error('Keine Verbindung zu LifeOS.')
  }
  const payload = await response.json().catch(() => null) as (JoState & { error?: string }) | null
  if (!response.ok || !payload || !Array.isArray(payload.turns)) {
    throw new Error(payload?.error || `Jo ist gerade nicht erreichbar (${response.status}).`)
  }
  return payload
}

export const loadJo = () => call('')
export const clearJo = () => call('', 'DELETE')
export const setJoFreeOnly = (freeOnly: boolean) => call('/settings', 'PUT', { freeOnly })
export const askJo = (question: string, newTopic = false) => call('/ask', 'POST', { id: crypto.randomUUID(), question, newTopic })
export const askJoVenice = (question: string) => call('/ask', 'POST', { id: crypto.randomUUID(), question, provider: 'venice' })
export const askJoPaid = (turnId: string) => call('/paid', 'POST', { id: crypto.randomUUID(), turnId })
export const askJoSubscription = (turnId: string, allowPrivate: boolean) => call('/subscription', 'POST', { id: crypto.randomUUID(), turnId, allowPrivate })

export function formatEur(value: number): string {
  if (value <= 0) return '0 €'
  if (value < 0.01) return 'unter 1 Cent'
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(value)
}

export function routeLabel(turn: JoTurn): string {
  switch (turn.route) {
    case 'sources': return 'Nur Fundstellen · 0 €'
    case 'free': return `Gratis-Modell · ${turn.model ?? 'unbekannt'} · 0 €`
    case 'subscription': return `ChatGPT-Abo · ${turn.model ?? 'unbekannt'}`
    case 'paid': return `${turn.model ?? 'Bezahltes Modell'} · ${formatEur(turn.costEur)}`
  }
}

/** Text for the normal capture flow. Nothing is saved before the user confirms it there. */
export function memoText(turn: JoTurn): string {
  const sources = turn.sources.map((source, index) => `[${index + 1}] ${source.title}`).join('\n')
  return [`Frage an Jo: ${turn.question}`, turn.answer, sources && `Quellen:\n${sources}`, `Antwort von: ${turn.model ?? 'Jo'}`]
    .filter(Boolean).join('\n\n')
}
