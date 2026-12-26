import { loadSyncCredentials } from './deviceSync'

export const CHATGPT_USAGE_URL = 'https://chatgpt.com/settings/usage'

export type Subscription = {
  /** The service on the server answers. */
  available: boolean
  connected: boolean
  otherRoom: boolean
  needsLogin: boolean
  limited: boolean
  /** Connected and not paused by a usage limit. */
  ready: boolean
  privateOk: boolean
  email: string | null
  model: string | null
  code?: string
  revoked?: boolean
}

async function call(path = '', body?: unknown): Promise<Subscription> {
  const credentials = loadSyncCredentials()
  if (!credentials) throw new Error('Dieses Gerät ist noch nicht gekoppelt.')
  let response: Response
  try {
    response = await fetch(`/api/chatgpt${path}`, {
      method: body === undefined ? 'GET' : 'POST',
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
  const payload = await response.json().catch(() => null) as (Subscription & { error?: string }) | null
  if (!response.ok || typeof payload?.connected !== 'boolean') throw new Error(payload?.error || `ChatGPT-Dienst nicht erreichbar (${response.status}).`)
  return payload
}

export const loadSubscription = () => call()
export const beginChatGptLogin = () => call('/begin', {})
export const allowPrivateForChatGpt = (allowed: boolean) => call('/private', { allowed })
export const disconnectChatGpt = () => call('/disconnect', {})

/** Two plain lines that work in the macOS, Linux and Windows terminal. */
export function loginCommands(origin: string, code: string): [string, string] {
  return [`curl -o chatgpt-login.mjs ${origin}/chatgpt-login.mjs`, `node chatgpt-login.mjs ${origin} ${code}`]
}
