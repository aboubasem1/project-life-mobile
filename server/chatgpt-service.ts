import { constants, createPublicKey, createDecipheriv, generateKeyPairSync, privateDecrypt, randomBytes, randomUUID, verify } from 'node:crypto'
import { mkdir, open, readFile, rename } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * Holds the owner's "Sign in with ChatGPT" session and asks OpenAI with it. Runs as its own container with its own
 * volume. LifeOS itself never receives a token: it relays an encrypted sign-in and gets answers back.
 * Docs: https://developers.openai.com/siwc/token-sharing-open-source
 */
const ISSUER = 'https://auth.openai.com'
const TOKEN_URL = `${ISSUER}/api/accounts/oauth/token`
const RESOURCE = 'https://api.openai.com/v1'
const PLAN_SCOPE = 'chatgpt.tokens.use.direct'
const CODE_MS = 15 * 60_000
const CODE_LETTERS = 'abcdefghjkmnpqrstuvwxyz123456789'
const LIMIT_PAUSE_MS = 15 * 60_000
const RENEW_AFTER_MS = 7 * 86_400_000
/** The refresh token can no longer be used. Everything else is temporary and keeps the session. */
const TERMINAL = new Set(['invalid_grant', 'invalid_refresh_token', 'token_expired', 'refresh_token_expired', 'refresh_token_invalidated', 'refresh_token_reused'])

type Account = {
  clientId: string; subject: string; email: string; scopes: string[]
  accessToken: string; refreshToken: string; idToken: string; expiresAt: number; savedAt: number
}
type Stored = { hostId: string; publicKey: string; privateKey: string; room: string | null; active: string | null; accounts: Record<string, Account> }
export type ChatGptStatus = {
  connected: boolean; otherRoom: boolean; needsLogin: boolean; limited: boolean; email: string | null; model: string | null
  /** When the service asks again after a limit. OpenAI does not say when the limit itself ends. */
  retryAt?: string | null
}

export class ServiceError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

type Json = Record<string, unknown>
const record = (value: unknown): Json => value && typeof value === 'object' && !Array.isArray(value) ? value as Json : {}
const text = (value: unknown): string => typeof value === 'string' ? value : ''
const codeOf = (payload: Json): string => {
  const code = text(record(payload.error).code) || text(payload.error) || text(payload.code)
  return /^[a-z0-9_]{1,80}$/.test(code) ? code : ''
}

function readSealed(sealed: Json, privateKey: string): Json {
  try {
    const key = privateDecrypt({ key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(text(sealed.key), 'base64'))
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(text(sealed.iv), 'base64'), { authTagLength: 16 })
    decipher.setAuthTag(Buffer.from(text(sealed.tag), 'base64'))
    return record(JSON.parse(Buffer.concat([decipher.update(Buffer.from(text(sealed.data), 'base64')), decipher.final()]).toString('utf8')))
  } catch {
    throw new ServiceError(422, 'Die Anmeldung konnte nicht gelesen werden.')
  }
}

export type Effort = 'low' | 'medium' | 'high'

export function createChatGptService(options: { dir: string; fetchImpl?: typeof fetch; now?: () => number; model?: string }) {
  const fetchImpl = options.fetchImpl ?? fetch
  const now = options.now ?? Date.now
  const file = join(options.dir, 'session.json')
  const codes = new Map<string, { room: string; until: number }>()
  let loaded: Promise<Stored> | null = null
  let queue: Promise<unknown> = Promise.resolve()
  let limitedUntil = 0
  let catalog: { clientId: string; model: string; quick: string; until: number } | null = null
  /** Turned off for good once the provider refuses the field. */
  let takesEffort = true

  async function save(stored: Stored): Promise<void> {
    await mkdir(options.dir, { recursive: true, mode: 0o700 })
    const temporary = `${file}.${randomUUID()}`
    const handle = await open(temporary, 'wx', 0o600)
    try {
      await handle.writeFile(JSON.stringify(stored))
      await handle.sync()
    } finally {
      await handle.close()
    }
    await rename(temporary, file)
  }

  function load(): Promise<Stored> {
    loaded ??= (async () => {
      try {
        return JSON.parse(await readFile(file, 'utf8')) as Stored
      } catch (error) {
        // A damaged file must not silently replace the saved session.
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
      const pair = generateKeyPairSync('rsa', {
        modulusLength: 3072, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      })
      const fresh: Stored = { hostId: `urn:uuid:${randomUUID()}`, publicKey: pair.publicKey, privateKey: pair.privateKey, room: null, active: null, accounts: {} }
      await save(fresh)
      return fresh
    })().catch(error => { loaded = null; throw error })
    return loaded
  }

  /** Every change of the session runs one after the other: a refresh token may be used only once. */
  function locked<T>(work: () => Promise<T>): Promise<T> {
    const next = queue.then(work, work)
    queue = next.catch(() => undefined)
    return next
  }

  async function request(url: string, init: RequestInit = {}, timeoutMs = 20_000): Promise<{ status: number; payload: Json }> {
    try {
      const response = await fetchImpl(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) })
      return { status: response.status, payload: record(await response.json().catch(() => ({}))) }
    } catch {
      throw new ServiceError(503, 'OpenAI ist gerade nicht erreichbar.')
    }
  }

  async function discover(name: 'jwks_uri' | 'revocation_endpoint'): Promise<string> {
    const { payload } = await request(`${ISSUER}/.well-known/openid-configuration`)
    const url = URL.canParse(text(payload[name])) ? new URL(text(payload[name])) : null
    if (url?.protocol !== 'https:' || !(url.hostname === 'openai.com' || url.hostname.endsWith('.openai.com'))) {
      throw new ServiceError(503, 'Die Anmeldedaten von OpenAI sind gerade nicht prüfbar.')
    }
    return url.href
  }

  async function verifyIdToken(token: string, clientId: string, nonce: string): Promise<{ subject: string; email: string }> {
    const invalid = () => new ServiceError(422, 'Die Anmeldung bei ChatGPT ist ungültig.')
    const [head, body, signature, ...rest] = token.split('.')
    if (!head || !body || !signature || rest.length) throw invalid()
    let header: Json, claims: Json
    try {
      header = record(JSON.parse(Buffer.from(head, 'base64url').toString('utf8')))
      claims = record(JSON.parse(Buffer.from(body, 'base64url').toString('utf8')))
    } catch {
      throw invalid()
    }
    const { payload } = await request(await discover('jwks_uri'))
    const jwk = (Array.isArray(payload.keys) ? payload.keys : []).map(record).find(key => key.kid === header.kid && key.kty === 'RSA')
    if (header.alg !== 'RS256' || !jwk) throw invalid()
    const key = createPublicKey({ key: jwk as never, format: 'jwk' })
    const seconds = now() / 1000
    const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
    if (
      !verify('RSA-SHA256', Buffer.from(`${head}.${body}`), key, Buffer.from(signature, 'base64url'))
      || claims.iss !== ISSUER || !audience.includes(clientId) || (audience.length > 1 && claims.azp !== clientId)
      || !(Number(claims.exp) > seconds - 60) || !nonce || claims.nonce !== nonce || !text(claims.sub)
    ) throw invalid()
    return { subject: text(claims.sub), email: text(claims.email) }
  }

  function tokensOf(payload: Json, before?: Account): Pick<Account, 'accessToken' | 'refreshToken' | 'idToken' | 'expiresAt' | 'savedAt' | 'scopes'> {
    const accessToken = text(payload.access_token)
    const refreshToken = text(payload.refresh_token) || before?.refreshToken || ''
    if (!accessToken || !refreshToken) throw new ServiceError(502, 'OpenAI hat keine vollständige Anmeldung geliefert.')
    return {
      accessToken, refreshToken, idToken: text(payload.id_token) || before?.idToken || '',
      expiresAt: now() + (Number(payload.expires_in) || 3600) * 1000, savedAt: now(),
      scopes: text(payload.scope) ? text(payload.scope).split(' ') : before?.scopes ?? [],
    }
  }

  async function activeAccount(room: string): Promise<Account> {
    const stored = await load()
    if (stored.room !== room) throw new ServiceError(409, 'Hier ist kein ChatGPT-Abo verbunden.')
    const account = stored.active ? stored.accounts[stored.active] : undefined
    if (!account?.refreshToken) throw new ServiceError(409, 'Bitte melde dich neu bei ChatGPT an.')
    return account
  }

  /** `staleToken` forces a refresh unless another request already replaced that token. */
  function freshAccount(room: string, staleToken?: string, maxAgeMs?: number): Promise<Account> {
    return locked(async () => {
      const account = await activeAccount(room)
      const old = maxAgeMs !== undefined && now() - account.savedAt > maxAgeMs
      if (account.accessToken !== staleToken && !old && account.expiresAt - now() > 120_000) return account
      const { status, payload } = await request(TOKEN_URL, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'refresh_token', client_id: account.clientId, refresh_token: account.refreshToken, resource: RESOURCE }).toString(),
      })
      const stored = await load()
      if (status !== 200) {
        const code = codeOf(payload)
        console.warn(`[chatgpt] refresh refused: ${status} ${code}`)
        if (!TERMINAL.has(code)) throw new ServiceError(503, 'Die ChatGPT-Anmeldung ist gerade nicht erneuerbar.')
        Object.assign(account, { accessToken: '', refreshToken: '', expiresAt: 0 })
        await save(stored)
        throw new ServiceError(409, 'Bitte melde dich neu bei ChatGPT an.')
      }
      Object.assign(account, tokensOf(payload, account))
      await save(stored)
      return account
    })
  }

  async function chooseModel(account: Account, effort?: Effort): Promise<string> {
    const pick = (from: NonNullable<typeof catalog>) => effort === 'low' ? from.quick : from.model
    if (catalog && catalog.clientId === account.clientId && catalog.until > now()) return pick(catalog)
    const { status, payload } = await request(`${RESOURCE}/models`, { headers: { Authorization: `Bearer ${account.accessToken}` } })
    if (status !== 200) throw refusal(status, payload)
    const slugs = (Array.isArray(payload.models) ? payload.models : []).map(record).filter(model => model.visibility === 'list').map(model => text(model.slug)).filter(Boolean)
    const model = options.model && slugs.includes(options.model) ? options.model : slugs[0]
    if (!model) throw new ServiceError(503, 'Dein ChatGPT-Abo bietet gerade kein Modell an.')
    // A small model for small questions spares the limit. Without one in the list the usual model answers.
    const quick = options.model ? model : slugs.find(slug => /(?:^|-)(?:luna|mini|nano)(?:-|$)/.test(slug)) ?? model
    catalog = { clientId: account.clientId, model, quick, until: now() + 3_600_000 }
    return pick(catalog)
  }

  /** Only fixed codes are logged or shown, never text from the provider. */
  function refusal(status: number, payload: Json): ServiceError {
    const code = codeOf(payload)
    console.warn(`[chatgpt] request refused: ${status} ${code}`)
    const suffix = ` (${[status, code].filter(Boolean).join(', ')})`
    if (code === 'subscription_sharing_usage_limit_exceeded' || status === 429) {
      limitedUntil = now() + LIMIT_PAUSE_MS
      return new ServiceError(429, `Das Limit deines ChatGPT-Abos ist erreicht.${suffix}`)
    }
    if (code === 'subscription_sharing_user_not_eligible') return new ServiceError(403, `Dein ChatGPT-Konto erlaubt diese Nutzung nicht.${suffix}`)
    if (status === 401) return new ServiceError(401, `ChatGPT nimmt die Anmeldung nicht an.${suffix}`)
    return new ServiceError(502, `ChatGPT hat keine Antwort geliefert.${suffix}`)
  }

  async function infer(account: Account, model: string, instructions: string, input: unknown, effort?: Effort): Promise<string> {
    let response: Response
    const signal = AbortSignal.timeout(120_000)
    try {
      response = await fetchImpl(`${RESOURCE}/responses`, {
        method: 'POST', redirect: 'error', signal,
        headers: { Authorization: `Bearer ${account.accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, instructions, input, store: false, stream: true, ...(effort && takesEffort ? { reasoning: { effort } } : {}) }),
      })
    } catch {
      throw new ServiceError(504, 'ChatGPT ist gerade nicht erreichbar.')
    }
    if (response.status === 400 && effort && takesEffort) {
      await response.body?.cancel().catch(() => undefined)
      takesEffort = false
      return infer(account, model, instructions, input)
    }
    if (!response.ok || !response.body) throw refusal(response.status, record(await response.json().catch(() => ({}))))
    let buffer = ''
    let answer = ''
    let done = false
    const read = (line: string) => {
      if (!line.startsWith('data:')) return
      let event: Json
      try { event = record(JSON.parse(line.slice(5))) } catch { return }
      if (event.type === 'response.output_text.delta') answer += text(event.delta)
      else if (event.type === 'response.completed') done = true
      else if (event.type === 'response.failed') throw refusal(200, record(event.response))
      else if (event.type === 'error') throw refusal(200, event)
      else if (event.type === 'response.incomplete') throw new ServiceError(502, 'ChatGPT hat die Antwort nicht beendet.')
    }
    try {
      const decoder = new TextDecoder()
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(chunk, { stream: true })
        const lines = buffer.split(/\r?\n/)
        buffer = lines.pop() ?? ''
        lines.forEach(read)
      }
      read(buffer)
    } catch (error) {
      if (error instanceof ServiceError) throw error
      throw new ServiceError(504, 'Die Verbindung zu ChatGPT ist abgebrochen.')
    }
    if (!done || !answer.trim()) throw new ServiceError(502, 'ChatGPT hat keine vollständige Antwort geliefert.')
    return answer.trim()
  }

  async function status(room: string): Promise<ChatGptStatus> {
    const stored = await load()
    const own = stored.room === room
    const account = own && stored.active ? stored.accounts[stored.active] : undefined
    return {
      connected: Boolean(account?.refreshToken), otherRoom: stored.room !== null && !own, needsLogin: Boolean(account && !account.refreshToken),
      limited: own && limitedUntil > now(), email: account?.email || null, model: account && catalog?.clientId === account.clientId ? catalog.model : null,
      retryAt: own && limitedUntil > now() ? new Date(limitedUntil).toISOString() : null,
    }
  }

  function roomOfCode(code: string): string {
    const entry = codes.get(code)
    if (!entry || entry.until < now()) throw new ServiceError(404, 'Der Code ist abgelaufen. Erzeuge in LifeOS einen neuen.')
    return entry.room
  }

  return {
    status,
    async begin(room: string): Promise<{ code: string }> {
      const stored = await load()
      if (stored.room !== null && stored.room !== room) throw new ServiceError(409, 'Das ChatGPT-Abo ist schon mit einem anderen LifeOS-Raum verbunden.')
      for (const [code, entry] of codes) if (entry.room === room || entry.until < now()) codes.delete(code)
      if (codes.size >= 20) throw new ServiceError(429, 'Bitte versuch es in ein paar Minuten noch einmal.')
      // 50 random bits for 15 minutes, easy to type from a phone screen.
      const letters = [...randomBytes(10)].map(byte => CODE_LETTERS[byte % 32]).join('')
      const code = `${letters.slice(0, 5)}-${letters.slice(5)}`
      codes.set(code, { room, until: now() + CODE_MS })
      return { code }
    },
    async params(code: string): Promise<{ publicKey: string; clientId: string | null }> {
      roomOfCode(code)
      const stored = await load()
      return { publicKey: stored.publicKey, clientId: stored.active }
    },
    async finish(code: string, sealed: unknown): Promise<ChatGptStatus> {
      return locked(async () => {
        const room = roomOfCode(code)
        const stored = await load()
        if (stored.room !== null && stored.room !== room) throw new ServiceError(409, 'Das ChatGPT-Abo ist schon mit einem anderen LifeOS-Raum verbunden.')
        const login = readSealed(record(sealed), stored.privateKey)
        const clientId = text(login.clientId)
        if (!/^[A-Za-z0-9_-]{4,200}$/.test(clientId) || clientId === 'dynamic_agent_client') throw new ServiceError(422, 'Die Registrierung bei ChatGPT ist unvollständig.')
        const payload = record(login.tokens)
        const identity = await verifyIdToken(text(payload.id_token), clientId, text(login.nonce))
        const tokens = tokensOf(payload)
        if (!tokens.scopes.includes(PLAN_SCOPE)) throw new ServiceError(422, 'Die Nutzung deines ChatGPT-Abos wurde nicht erlaubt.')
        const known = Object.hasOwn(stored.accounts, clientId) ? stored.accounts[clientId] : undefined
        if (known && known.subject !== identity.subject) throw new ServiceError(409, 'Das ist ein anderes ChatGPT-Konto. Starte das Programm mit dem Zusatz --neu.')
        // Only one account is active. Tokens of an earlier one are not kept lying around.
        for (const other of Object.values(stored.accounts)) Object.assign(other, { accessToken: '', refreshToken: '', idToken: '', expiresAt: 0 })
        stored.accounts[clientId] = { clientId, ...identity, ...tokens }
        stored.active = clientId
        stored.room = room
        await save(stored)
        codes.delete(code)
        limitedUntil = 0
        catalog = null
        return status(room)
      })
    },
    async ask(room: string, instructions: string, input: unknown, effort?: Effort): Promise<{ content: string; model: string }> {
      if (limitedUntil > now()) throw new ServiceError(429, 'Das Limit deines ChatGPT-Abos ist erreicht.')
      let account = await freshAccount(room)
      const run = async () => {
        const model = await chooseModel(account, effort)
        return { content: await infer(account, model, instructions, input, effort), model }
      }
      try {
        return await run()
      } catch (error) {
        if (!(error instanceof ServiceError) || error.status !== 401) throw error
        account = await freshAccount(room, account.accessToken)
        return run()
      }
    },
    /** Keeps the 30-day session alive when YO is not used for weeks. Sends no question. */
    async renew(): Promise<void> {
      const stored = await load()
      if (stored.room && stored.active && stored.accounts[stored.active]?.refreshToken) await freshAccount(stored.room, undefined, RENEW_AFTER_MS)
    },
    async disconnect(room: string): Promise<{ revoked: boolean }> {
      return locked(async () => {
        const stored = await load()
        if (stored.room !== room) throw new ServiceError(409, 'Hier ist kein ChatGPT-Abo verbunden.')
        const account = stored.active ? stored.accounts[stored.active] : undefined
        let revoked = !account?.refreshToken
        for (let attempt = 0; account && !revoked && attempt < 2; attempt += 1) {
          revoked = await discover('revocation_endpoint').then(url => request(url, {
            method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ token: account.refreshToken, token_type_hint: 'refresh_token', client_id: account.clientId }).toString(),
          })).then(result => result.status === 200, () => false)
        }
        // The registration stays for a later sign-in with the same account, the tokens go.
        if (account) Object.assign(account, { accessToken: '', refreshToken: '', idToken: '', expiresAt: 0 })
        stored.room = null
        await save(stored)
        catalog = null
        return { revoked }
      })
    },
  }
}
