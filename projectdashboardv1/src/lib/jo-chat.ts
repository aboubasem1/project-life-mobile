import type { Subscription } from './chatgpt'
import type { JoCodeJob } from './jo-code'
import { loadSyncCredentials } from './deviceSync'
import { DEFAULT_JO_STYLE, isJoStyle, joAnswerText, type JoStyle } from './jo-style'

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
  /** Only for a message that started a coding job. */
  job?: JoCodeJob
}
/** `legacy` is the history from before there were several chats. */
export type JoChatInfo = { id: string; title: string; updatedAt: string; private: boolean; pending: boolean }
export type JoState = {
  chatId: string | null
  chats: JoChatInfo[]
  freeOnly: boolean
  freeReady: boolean
  paid: { ready: boolean; maxEur: number; model: string; monthEur: number; monthLimitEur: number }
  venice?: { ready: boolean; model: string; maxEur: number }
  abliteration?: { ready: boolean; model: string; maxEur: number }
  subscription: Subscription
  /** Claude over the API: set up, switched on, allowed for private questions. */
  claude?: { ready: boolean; on: boolean; privateOk: boolean }
  /** The coding agents on the server can be reached. */
  codeReady?: boolean
  turns: JoTurn[]
}

export function joChatPaired(): boolean {
  return Boolean(loadSyncCredentials())
}

export async function callJo<T>(path: string, method: string, body: unknown, valid: (value: unknown) => value is T): Promise<T> {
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
  const payload = await response.json().catch(() => null) as unknown
  if (!response.ok || !valid(payload)) {
    throw new Error((payload as { error?: string } | null)?.error || `YO ist gerade nicht erreichbar (${response.status}).`)
  }
  return payload
}

async function call(path: string, method = 'GET', body?: unknown): Promise<JoState> {
  const payload = await callJo(path, method, body, (value): value is JoState => Array.isArray((value as JoState | null)?.turns))
  return { ...payload, chatId: payload.chatId ?? null, chats: payload.chats ?? [] }
}

const inChat = (chatId?: string) => chatId ? `?chat=${encodeURIComponent(chatId)}` : ''
/** Without a chat the server answers with the latest one. */
export const loadJo = (chatId?: string) => call(inChat(chatId))
export const clearJo = () => call('', 'DELETE')
export const deleteJoChat = (chatId: string) => call(inChat(chatId), 'DELETE')
export const setJoFreeOnly = (freeOnly: boolean, chatId?: string) => call(`/settings${inChat(chatId)}`, 'PUT', { freeOnly })
export const setJoClaude = (change: { claudeOn?: boolean; claudePrivate?: boolean }, chatId?: string) => call(`/settings${inChat(chatId)}`, 'PUT', change)

export type JoLimit = { id: string; label: string; state: 'ok' | 'near' | 'out' | 'off' | 'unknown'; text: string; until: string | null }
export const loadJoLimits = () => callJo('/limits', 'GET', undefined, (value): value is { limits: JoLimit[] } => Array.isArray((value as { limits?: unknown } | null)?.limits)).then(value => value.limits)

/** „ab 16:30“, with the day when it is not today. */
export function joLimitUntil(until: string | null, now = new Date()): string {
  const at = until ? new Date(until) : null
  if (!at || Number.isNaN(at.getTime()) || at <= now) return ''
  const time = at.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
  return at.toDateString() === now.toDateString() ? `ab ${time}` : `ab ${at.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })} ${time}`
}
export const askJo = (question: string, newTopic = false, style = DEFAULT_JO_STYLE, chatId?: string) => call('/ask', 'POST', { id: crypto.randomUUID(), question, newTopic, style, chatId })
export const askJoVenice = (question: string, style = DEFAULT_JO_STYLE, chatId?: string) => call('/ask', 'POST', { id: crypto.randomUUID(), question, provider: 'venice', style, chatId })
export const askJoAbliteration = (question: string, style = DEFAULT_JO_STYLE, chatId?: string) => call('/ask', 'POST', { id: crypto.randomUUID(), question, provider: 'abliteration', style, chatId })
export const askJoPaid = (turnId: string, style = DEFAULT_JO_STYLE) => call('/paid', 'POST', { id: crypto.randomUUID(), turnId, style })
export const askJoSubscription = (turnId: string, allowPrivate: boolean, style = DEFAULT_JO_STYLE) => call('/subscription', 'POST', { id: crypto.randomUUID(), turnId, allowPrivate, style })

const STYLE_KEY = 'lifeos.yo.answer-style.v1'
export function loadJoStyle(): JoStyle {
  try {
    const value = localStorage.getItem(STYLE_KEY)
    return isJoStyle(value) ? value : DEFAULT_JO_STYLE
  } catch { return DEFAULT_JO_STYLE }
}
export function saveJoStyle(style: JoStyle): void {
  try { localStorage.setItem(STYLE_KEY, style) } catch { /* still usable in the current chat */ }
}

export function formatEur(value: number): string {
  if (value <= 0) return '0 €'
  if (value < 0.01) return 'unter 1 Cent'
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(value)
}

/** „Status quo“ is counted on the server from the projects, see server/jo-status.ts. */
export const isStatusTurn = (turn: JoTurn) => turn.route === 'sources' && turn.model === 'LifeOS-Projekte'

export function routeLabel(turn: JoTurn): string {
  switch (turn.route) {
    case 'sources': return isStatusTurn(turn) ? 'Aus deinen LifeOS-Projekten · ohne KI-Modell' : 'Nur Fundstellen · 0 €'
    case 'free': return `Gratis-Modell · ${turn.model ?? 'unbekannt'} · 0 €`
    case 'subscription': return `ChatGPT-Abo · ${turn.model ?? 'unbekannt'}`
    case 'paid': return `${turn.model ?? 'Bezahltes Modell'} · ${formatEur(turn.costEur)}`
  }
}

/** Text for the normal capture flow. Nothing is saved before the user confirms it there. */
export function memoText(turn: JoTurn): string {
  const sources = turn.sources.map((source, index) => `[${index + 1}] ${source.title}`).join('\n')
  return [`Frage an YO: ${turn.question}`, joAnswerText(turn.answer), sources && `Quellen:\n${sources}`, `Antwort von: ${turn.model ?? 'YO'}`]
    .filter(Boolean).join('\n\n')
}

/** Chats by age in the local time zone, newest first. Empty groups are left out. */
export function groupChats(chats: JoChatInfo[], now = new Date()): Array<{ label: string; chats: JoChatInfo[] }> {
  const dayStart = (back: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - back).getTime()
  const groups = [
    { label: 'Heute', from: dayStart(0) }, { label: 'Gestern', from: dayStart(1) },
    { label: 'Letzte 7 Tage', from: dayStart(7) }, { label: 'Älter', from: -Infinity },
  ].map(group => ({ ...group, chats: [] as JoChatInfo[] }))
  for (const chat of [...chats].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))) {
    groups.find(group => Date.parse(chat.updatedAt) >= group.from)?.chats.push(chat)
  }
  return groups.filter(group => group.chats.length).map(({ label, chats: list }) => ({ label, chats: list }))
}
