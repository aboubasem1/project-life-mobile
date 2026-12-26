import { createHash, randomBytes, randomInt } from 'node:crypto'
import { databaseConfigured, databaseQuery, databaseTransaction, type SqlQuery } from './database.js'
import { newSecret, plainText, secretHash } from './agent-access.js'
import { syncJson } from './sync-core.js'

/**
 * OAuth 2.1 sign-in for Claude and ChatGPT. The browser page only shows a code.
 * The owner approves it inside LifeOS on a paired device, so no LifeOS password or device key ever reaches the browser.
 */
const RESOURCE_META = '/.well-known/oauth-protected-resource'
const SERVER_META = '/.well-known/oauth-authorization-server'
const REQUEST_MINUTES = 10
const ACCESS_SECONDS = 3_600
const REFRESH_DAYS = 90
const SCOPE = 'memory'
const CODE_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ23456789'

export const mcpUrl = (origin: string) => `${origin}/api/mcp`
export const resourceMetaUrl = (origin: string) => `${origin}${RESOURCE_META}/api/mcp`

export function isAgentOAuthPath(pathname: string): boolean {
  return pathname === RESOURCE_META || pathname === `${RESOURCE_META}/api/mcp` || pathname === SERVER_META || pathname.startsWith('/api/oauth/')
}

/** Only the known apps and programs on the owner's own computer may receive a sign-in. */
export function allowedRedirect(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 400) return false
  let url: URL
  try { url = new URL(value) } catch { return false }
  if (url.username || url.password || url.hash) return false
  if (url.protocol === 'http:') return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' || url.port) return false
  if (url.hostname === 'claude.ai' || url.hostname === 'claude.com') return url.pathname === '/api/mcp/auth_callback'
  return url.hostname === 'chatgpt.com' && /^\/connector(\/|_platform_oauth_redirect$)/.test(url.pathname)
}

type Client = { name: string; redirects: string[] }

/** The id carries the registration itself. Nothing is stored for an unknown caller, and the redirect list is checked on every use. */
export function encodeClient(client: Client): string {
  return `lc_${Buffer.from(JSON.stringify([client.name, client.redirects])).toString('base64url')}`
}
export function decodeClient(id: unknown): Client | null {
  if (typeof id !== 'string' || !id.startsWith('lc_') || id.length > 4_000) return null
  try {
    const [name, redirects] = JSON.parse(Buffer.from(id.slice(3), 'base64url').toString()) as [unknown, unknown]
    if (!plainText(name, 60) || !Array.isArray(redirects) || !redirects.length || !redirects.every(allowedRedirect)) return null
    return { name: plainText(name, 60), redirects }
  } catch { return null }
}

/** Local programs listen on a different port each time (RFC 8252). */
function registered(client: Client, redirect: string | null): redirect is string {
  if (!allowedRedirect(redirect)) return false
  const comparable = (value: string) => {
    const url = new URL(value)
    if (url.protocol === 'http:') url.port = ''
    return url.href
  }
  return client.redirects.some(item => comparable(item) === comparable(redirect))
}

const oauthError = (error: string, description: string, status = 400) => syncJson({ error, error_description: description }, status)
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`)

function page(body: string, script = '', status = 200): Response {
  const nonce = randomBytes(16).toString('base64')
  return new Response(`<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>LifeOS verbinden</title><style nonce="${nonce}">
:root{color-scheme:light dark}body{margin:0;min-height:100dvh;display:grid;place-items:center;font:17px/1.5 system-ui,sans-serif;background:Canvas;color:CanvasText}
main{max-width:24rem;padding:24px}h1{font-size:1.4rem;margin:0 0 12px}ol{padding-left:1.2em}
.code{font:700 2rem/1.2 ui-monospace,monospace;letter-spacing:.12em;margin:20px 0;user-select:all}
a.open{display:block;min-height:48px;line-height:48px;text-align:center;border-radius:14px;background:CanvasText;color:Canvas;text-decoration:none;font-weight:600}
</style></head><body><main>${body}</main>${script && `<script nonce="${nonce}">${script}</script>`}</body></html>`, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
    },
  })
}

async function register(request: Request): Promise<Response> {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null
  const redirects = Array.isArray(body?.redirect_uris) ? body.redirect_uris : []
  if (!redirects.length || redirects.length > 6 || !redirects.every(allowedRedirect)) {
    return oauthError('invalid_redirect_uri', 'Only Claude, ChatGPT and programs on this computer can connect.')
  }
  const name = plainText(body?.client_name, 60) || new URL(redirects[0]).hostname
  return syncJson({
    client_id: encodeClient({ name, redirects }),
    client_name: name,
    redirect_uris: redirects,
    token_endpoint_auth_method: 'none',
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
  }, 201)
}

async function authorize(url: URL): Promise<Response> {
  const query = url.searchParams
  const client = decodeClient(query.get('client_id'))
  const redirect = query.get('redirect_uri')
  // Without a known redirect nothing may be sent anywhere.
  if (!client || !registered(client, redirect)) {
    return page('<h1>Verbindung nicht möglich</h1><p>Die App ist in LifeOS nicht zugelassen. Starte die Verbindung in der App noch einmal.</p>', '', 400)
  }
  const back = (error: string) => {
    const target = new URL(redirect)
    target.searchParams.set('error', error)
    if (query.get('state')) target.searchParams.set('state', query.get('state')!)
    return new Response(null, { status: 302, headers: { Location: target.href, 'Cache-Control': 'no-store' } })
  }
  if (query.get('response_type') !== 'code') return back('unsupported_response_type')
  const challenge = query.get('code_challenge') ?? ''
  if (query.get('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return back('invalid_request')
  const resource = query.get('resource')
  if (resource && resource.replace(/\/$/, '') !== mcpUrl(url.origin)) return back('invalid_target')
  if ((query.get('state')?.length ?? 0) > 2_000) return back('invalid_request')

  await databaseQuery('DELETE FROM lifeos_agent_requests WHERE expires_at < now()')
  // Approved, but the app never finished the sign-in.
  await databaseQuery(`
    DELETE FROM lifeos_agents a WHERE client_id IS NOT NULL AND created_at < now() - interval '15 minutes'
      AND NOT EXISTS (SELECT 1 FROM lifeos_agent_tokens t WHERE t.agent_id = a.id)
  `)
  const waiting = await databaseQuery<{ count: string }>('SELECT count(*) FROM lifeos_agent_requests')
  if (Number(waiting.rows[0].count) >= 1_000) return back('temporarily_unavailable')

  const secret = newSecret()
  const code = Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')
  await databaseQuery(`
    INSERT INTO lifeos_agent_requests (secret_hash, user_code, client_id, client_name, redirect_uri, state, code_challenge, expires_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, now() + make_interval(mins => $8))
  `, [secretHash(secret), code, query.get('client_id'), client.name, redirect, query.get('state'), challenge, REQUEST_MINUTES])
  const shown = `${code.slice(0, 4)}-${code.slice(4)}`
  return page(`<h1>${escapeHtml(client.name)} mit LifeOS verbinden</h1>
<ol><li>Öffne LifeOS auf einem gekoppelten Gerät.</li><li>Gib unter Einstellungen → Integrationen diesen Code ein:</li></ol>
<p class="code">${shown}</p><p><a class="open" href="/#/integrations?code=${shown}" target="_blank" rel="noopener">LifeOS in diesem Browser öffnen</a></p>
<p id="s" role="status">Warte auf deine Zustimmung. Lass diese Seite offen. Der Code gilt ${REQUEST_MINUTES} Minuten.</p>`,
  `const s=document.getElementById('s'),k=${JSON.stringify(secret)};
async function poll(){try{const r=await fetch('/api/oauth/status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret:k})});const d=await r.json();
if(d.redirect){s.textContent=d.denied?'Abgelehnt.':'Verbunden. Du wirst zurückgeleitet.';location.replace(d.redirect);return}
if(r.status===404){s.textContent='Der Code ist abgelaufen. Starte die Verbindung in der App noch einmal.';return}}catch{}setTimeout(poll,2000)}poll()`)
}

async function status(request: Request): Promise<Response> {
  const body = await request.json().catch(() => null) as { secret?: unknown } | null
  const secret = typeof body?.secret === 'string' ? secretHash(body.secret) : ''
  return databaseTransaction(async query => {
    const result = await query<{ status: string; redirect_uri: string; state: string | null }>(
      'SELECT * FROM lifeos_agent_requests WHERE secret_hash = $1 AND expires_at > now() FOR UPDATE', [secret])
    const row = result.rows[0]
    if (!row || row.status === 'issued') return syncJson({ error: 'expired' }, 404)
    if (row.status === 'pending') return syncJson({ pending: true })
    const target = new URL(row.redirect_uri)
    if (row.state) target.searchParams.set('state', row.state)
    if (row.status === 'denied') {
      target.searchParams.set('error', 'access_denied')
      await query('DELETE FROM lifeos_agent_requests WHERE secret_hash = $1', [secret])
      return syncJson({ redirect: target.href, denied: true })
    }
    const code = newSecret()
    await query(`
      UPDATE lifeos_agent_requests SET status = 'issued', code_hash = $2, expires_at = now() + interval '2 minutes' WHERE secret_hash = $1
    `, [secret, secretHash(code)])
    target.searchParams.set('code', code)
    return syncJson({ redirect: target.href })
  })
}

async function issue(query: SqlQuery, agentId: string): Promise<Response> {
  const access = `lm_${newSecret()}`
  const refresh = `lr_${newSecret()}`
  await query(`
    INSERT INTO lifeos_agent_tokens (token_hash, agent_id, kind, expires_at) VALUES
      ($1, $3, 'access', now() + make_interval(secs => $4)), ($2, $3, 'refresh', now() + make_interval(days => $5))
  `, [secretHash(access), secretHash(refresh), agentId, ACCESS_SECONDS, REFRESH_DAYS])
  await query(`
    DELETE FROM lifeos_agent_tokens WHERE agent_id = $1 AND (expires_at < now() OR used_at < now() - interval '1 day')
  `, [agentId])
  return syncJson({ access_token: access, token_type: 'Bearer', expires_in: ACCESS_SECONDS, refresh_token: refresh, scope: SCOPE })
}

async function token(request: Request): Promise<Response> {
  const form = new URLSearchParams(await request.text())
  const clientId = form.get('client_id') ?? ''
  const refused = () => oauthError('invalid_grant', 'The sign-in is invalid or expired.')
  if (!decodeClient(clientId)) return oauthError('invalid_client', 'Unknown client.', 401)
  if (form.get('grant_type') === 'authorization_code') {
    return databaseTransaction(async query => {
      // Removed on first use, so a code never works twice.
      const result = await query<{ client_id: string; redirect_uri: string; code_challenge: string; agent_id: string | null }>(`
        DELETE FROM lifeos_agent_requests WHERE code_hash = $1 AND status = 'issued' AND expires_at > now() RETURNING *
      `, [secretHash(form.get('code') ?? '')])
      const row = result.rows[0]
      const challenge = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url')
      const redirect = form.get('redirect_uri')
      if (!row?.agent_id || row.client_id !== clientId || row.code_challenge !== challenge || (redirect !== null && redirect !== row.redirect_uri)) return refused()
      return issue(query, row.agent_id)
    })
  }
  if (form.get('grant_type') === 'refresh_token') {
    return databaseTransaction(async query => {
      // A renewed token stays valid for one minute, because an app may lose the first answer or ask twice at once.
      const result = await query<{ agent_id: string }>(`
        UPDATE lifeos_agent_tokens t SET used_at = coalesce(t.used_at, now()) FROM lifeos_agents a
        WHERE t.token_hash = $1 AND t.kind = 'refresh' AND a.id = t.agent_id AND a.client_id = $2
          AND t.expires_at > now() AND (t.used_at IS NULL OR t.used_at > now() - interval '1 minute')
        RETURNING t.agent_id
      `, [secretHash(form.get('refresh_token') ?? ''), clientId])
      return result.rows[0] ? issue(query, result.rows[0].agent_id) : refused()
    })
  }
  return oauthError('unsupported_grant_type', 'Use authorization_code or refresh_token.')
}

export async function handleAgentOAuth(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const pathname = url.pathname.replace(/\/$/, '')
  const get = request.method === 'GET' || request.method === 'HEAD'
  if (get && pathname.startsWith(RESOURCE_META)) {
    return syncJson({
      resource: mcpUrl(url.origin), authorization_servers: [url.origin], scopes_supported: [SCOPE], bearer_methods_supported: ['header'], resource_name: 'LifeOS',
    })
  }
  if (get && pathname === SERVER_META) {
    return syncJson({
      issuer: url.origin,
      authorization_endpoint: `${url.origin}/api/oauth/authorize`,
      token_endpoint: `${url.origin}/api/oauth/token`,
      registration_endpoint: `${url.origin}/api/oauth/register`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      scopes_supported: [SCOPE, 'offline_access'],
    })
  }
  if (request.method === 'POST' && pathname === '/api/oauth/register') return register(request)
  if (!databaseConfigured()) return oauthError('temporarily_unavailable', 'LifeOS database is not available.', 503)
  if (get && pathname === '/api/oauth/authorize') return authorize(url)
  if (request.method === 'POST' && pathname === '/api/oauth/status') return status(request)
  if (request.method === 'POST' && pathname === '/api/oauth/token') return token(request)
  return syncJson({ error: 'Not found' }, 404)
}
