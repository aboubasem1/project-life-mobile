import type { ChatGptStatus, Effort } from './chatgpt-service.js'
import { databaseQuery } from './database.js'
import { SyncHttpError } from './http-error.js'
import type { JoMessage } from './jo-models.js'
import { readSyncJson, syncJson } from './sync-core.js'

/** The LifeOS side of the `chatgpt` container. No token passes here, only an encrypted sign-in. */
export type Subscription = ChatGptStatus & { available: boolean; ready: boolean; privateOk: boolean }

async function call<T>(path: string, body: unknown, timeoutMs = 15_000): Promise<T> {
  const base = process.env.CHATGPT_SERVICE_URL?.trim()
  if (!base) throw new SyncHttpError(503, 'Der ChatGPT-Dienst ist nicht eingerichtet.')
  let response: Response
  try {
    response = await fetch(`${base}${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs),
    })
  } catch {
    throw new SyncHttpError(503, 'Der ChatGPT-Dienst ist gerade nicht erreichbar.')
  }
  const payload = await response.json().catch(() => ({})) as T & { error?: string }
  if (!response.ok) throw new SyncHttpError(response.status === 401 ? 502 : response.status, payload.error || 'Der ChatGPT-Dienst hat einen Fehler.')
  return payload
}

export async function readSubscription(roomId: string): Promise<Subscription> {
  const off: ChatGptStatus = { connected: false, otherRoom: false, needsLogin: false, limited: false, email: null, model: null }
  if (!process.env.CHATGPT_SERVICE_URL?.trim()) return { ...off, available: false, ready: false, privateOk: false }
  const [status, consent] = await Promise.all([
    call<ChatGptStatus>('/status', { room: roomId }, 3_000).catch(() => null),
    databaseQuery<{ subscription_private: boolean }>('SELECT subscription_private FROM lifeos_jo_settings WHERE room_id = $1', [roomId]),
  ])
  return {
    ...(status ?? off), available: status !== null, ready: Boolean(status?.connected && !status.limited),
    privateOk: consent.rows[0]?.subscription_private ?? false,
  }
}

export async function setSubscriptionPrivate(roomId: string, allowed: boolean): Promise<void> {
  await databaseQuery(`
    INSERT INTO lifeos_jo_settings (room_id, subscription_private) VALUES ($1, $2)
    ON CONFLICT (room_id) DO UPDATE SET subscription_private = EXCLUDED.subscription_private, updated_at = now()
  `, [roomId, allowed])
}

export function askSubscription(roomId: string, messages: JoMessage[], effort?: Effort): Promise<{ content: string; model: string }> {
  return call('/ask', {
    room: roomId,
    instructions: messages.filter(message => message.role === 'system').map(message => message.content).join('\n'),
    input: messages.filter(message => message.role !== 'system'),
    effort,
  }, 200_000)
}

/** Called by the sign-in program on the owner's computer. The short-lived code is its only right. */
export async function handleChatGptLogin(request: Request): Promise<Response> {
  const step = new URL(request.url).pathname.replace(/\/$/, '').split('/').at(-1)
  if (request.method !== 'POST' || (step !== 'params' && step !== 'finish')) return syncJson({ error: 'Not found' }, 404)
  const body = await readSyncJson<{ code?: unknown; sealed?: unknown }>(request)
  const code = typeof body?.code === 'string' ? body.code : ''
  if (step === 'params') return syncJson(await call('/params', { code }))
  const { connected, email } = await call<ChatGptStatus>('/finish', { code, sealed: body.sealed }, 60_000)
  return syncJson({ connected, email })
}

/** Owner actions on a paired device. The caller has already checked the device. */
export async function handleChatGptOwner(roomId: string, pathname: string, method: string, request: Request): Promise<Response | null> {
  if (pathname === '/api/chatgpt' && method === 'GET') return syncJson(await readSubscription(roomId))
  if (method !== 'POST') return null
  if (pathname === '/api/chatgpt/begin') return syncJson({ ...await readSubscription(roomId), ...await call<{ code: string }>('/begin', { room: roomId }) })
  if (pathname === '/api/chatgpt/private') {
    const body = await readSyncJson<{ allowed?: unknown }>(request)
    if (typeof body?.allowed !== 'boolean') throw new SyncHttpError(422, 'Ungültige Einstellung.')
    if (body.allowed && !(await readSubscription(roomId)).connected) throw new SyncHttpError(409, 'Hier ist kein ChatGPT-Abo verbunden.')
    await setSubscriptionPrivate(roomId, body.allowed)
    return syncJson(await readSubscription(roomId))
  }
  if (pathname === '/api/chatgpt/disconnect') {
    // The consent belongs to the connected account.
    await setSubscriptionPrivate(roomId, false)
    const { revoked } = await call<{ revoked: boolean }>('/disconnect', { room: roomId }, 90_000)
    return syncJson({ ...await readSubscription(roomId), revoked })
  }
  return null
}
