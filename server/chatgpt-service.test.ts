// @vitest-environment node
import { spawn } from 'node:child_process'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createChatGptService, ServiceError } from './chatgpt-service.ts'

const LOGIN = resolve(import.meta.dirname, '../projectdashboardv1/public/chatgpt-login.mjs')
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const scope = 'chatgpt.tokens.use.direct email offline_access openid profile resource.invoke'
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status })
const sse = (...events: unknown[]) => new Response(events.map(event => `event: x\ndata: ${JSON.stringify(event)}\n\n`).join(''), { status: 200 })
const delta = (text: string) => ({ type: 'response.output_text.delta', delta: text })

describe('ChatGPT service', () => {
  let dir = '', home = '', clock = 0, server: Server, origin = ''
  let calls: Array<{ url: string; body: string; auth: string }> = []
  let refresh: () => Response
  let answer: () => Response
  let grant: Record<string, unknown> = {}
  let claims: Record<string, unknown> = {}
  let challenge = ''
  let count = 0
  let service: ReturnType<typeof createChatGptService>

  function idToken(nonce: string, clientId: string): string {
    const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
    const body = `${part({ alg: 'RS256', kid: 'k1' })}.${part({ iss: 'https://auth.openai.com', aud: clientId, sub: 'user-1', email: 'a@example.com', exp: clock / 1000 + 600, nonce, ...claims })}`
    return `${body}.${sign('RSA-SHA256', Buffer.from(body), privateKey).toString('base64url')}`
  }

  const fetchImpl = (async (target: string, init?: RequestInit) => {
    const url = String(target)
    const body = String(init?.body ?? '')
    calls.push({ url, body, auth: new Headers(init?.headers).get('authorization') ?? '' })
    await new Promise(done => setTimeout(done, 5))
    if (url.endsWith('/openid-configuration')) return json({ jwks_uri: 'https://auth.openai.com/.well-known/jwks.json', revocation_endpoint: 'https://auth.openai.com/revoke' })
    if (url.endsWith('/jwks.json')) return json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1' }] })
    if (url.endsWith('/oauth/token')) return refresh()
    if (url.endsWith('/v1/models')) return json({ models: [{ slug: 'hidden', visibility: 'hide' }, { slug: 'top', visibility: 'list' }, { slug: 'small', visibility: 'list' }, { slug: 'gpt-9-mini', visibility: 'list' }] })
    if (url.endsWith('/v1/responses')) return answer()
    if (url.endsWith('/revoke')) return new Response('', { status: 200 })
    throw new Error(`unexpected ${url}`)
  }) as never
  const start = () => createChatGptService({ dir, fetchImpl, now: () => clock })

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'chatgpt-')); home = await mkdtemp(join(tmpdir(), 'chatgpt-home-'))
    clock = Date.now(); calls = []; claims = {}; count = 0; challenge = ''
    grant = { access_token: 'access-0', refresh_token: 'refresh-0', expires_in: 3600, scope }
    refresh = () => { count += 1; return json({ access_token: `access-${count}`, refresh_token: `refresh-${count}`, expires_in: 3600, scope }) }
    answer = () => sse(delta('Hallo '), delta('Welt'), { type: 'response.completed' })
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    service = start()
    // Plays LifeOS for the sign-in program and OpenAI's token endpoint.
    server = createServer((request, response) => {
      void (async () => {
        let raw = ''
        for await (const chunk of request) raw += chunk
        if (request.url === '/api/accounts/oauth/token') {
          const form = new URLSearchParams(raw)
          expect(createHash('sha256').update(form.get('code_verifier')!).digest('base64url')).toBe(challenge)
          return grant.id_token ? grant : { ...grant, id_token: idToken(currentNonce, form.get('client_id')!) }
        }
        // Base64 has neither "-" nor "_", so encrypted data cannot match by chance.
        expect(raw).not.toMatch(/access-|refresh-|id_token/)
        const body = JSON.parse(raw) as { code: string; sealed?: unknown }
        return request.url === '/api/chatgpt/login/params' ? service.params(body.code) : service.finish(body.code, body.sealed)
      })().then(value => response.end(JSON.stringify(value)), (error: Error) => {
        response.statusCode = error instanceof ServiceError ? error.status : 500
        response.end(JSON.stringify({ error: error.message }))
      })
    })
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    server.close()
    await Promise.all([dir, home].map(path => rm(path, { recursive: true, force: true })))
  })

  let currentNonce = ''
  /** Runs the real sign-in program and plays the browser. */
  async function login(room = 'room', options: { clientId?: string; args?: string[]; query?: Record<string, string> } = {}) {
    const { code } = await service.begin(room)
    const patch = `const real=globalThis.fetch;globalThis.fetch=(u,i)=>real(String(u).replace('https://auth.openai.com',${JSON.stringify(origin)}),i)`
    const child = spawn(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(patch)}`, LOGIN, origin, code, '--ohne-browser', ...options.args ?? []], { env: { ...process.env, HOME: home, USERPROFILE: home } })
    let out = ''
    const exit = new Promise<number | null>(done => child.on('exit', done))
    child.stderr.on('data', chunk => { out += chunk })
    const url = await new Promise<URL>(done => child.stdout.on('data', chunk => { out += chunk; const found = /https:\S+/.exec(out); if (found) done(new URL(found[0])) }))
    currentNonce = url.searchParams.get('nonce')!
    challenge = url.searchParams.get('code_challenge')!
    const back = new URL(url.searchParams.get('redirect_uri')!)
    expect((await fetch(`${back}?code=x&state=wrong`)).status).toBe(404)
    back.search = new URLSearchParams({ code: 'one', state: url.searchParams.get('state')!, client_id: options.clientId ?? 'oaiapp_1', ...options.query }).toString()
    const page = await (await fetch(back)).text()
    return { url, page, out, exit: await exit }
  }

  it('signs in through the real program without showing a token to LifeOS', async () => {
    const { url, page, out, exit } = await login()
    expect(url.origin + url.pathname).toBe('https://auth.openai.com/api/accounts/authorize')
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: 'dynamic_agent_client', agent_name_hint: 'LifeOS', response_type: 'code', code_challenge_method: 'S256', resource: 'https://api.openai.com/v1',
      scope: 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct',
    })
    expect(url.searchParams.get('redirect_uri')).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/)
    expect({ page, exit }).toEqual({ page: 'Verbunden mit a@example.com. Du kannst dieses Fenster schließen.', exit: 0 })
    expect(out).not.toMatch(/access-0|refresh-0/)
    expect(await service.status('room')).toMatchObject({ connected: true, email: 'a@example.com' })
    expect((await stat(join(dir, 'session.json'))).mode & 0o777).toBe(0o600)
    // The server is a host of its own. The id of the computer must not replace it.
    expect(JSON.parse(await readFile(join(dir, 'session.json'), 'utf8')).hostId).not.toBe(url.searchParams.get('ext_agent_host_id'))
  })

  it('asks with the documented fields and survives a restart', async () => {
    await login()
    service = start()
    expect(await service.ask('room', 'Regeln', [{ role: 'user', content: 'Frage' }])).toEqual({ content: 'Hallo Welt', model: 'top' })
    const sent = calls.find(call => call.url.endsWith('/responses'))!
    expect(sent.auth).toBe('Bearer access-0')
    expect(JSON.parse(sent.body)).toEqual({ model: 'top', instructions: 'Regeln', input: [{ role: 'user', content: 'Frage' }], store: false, stream: true })
  })

  it('chooses by effort, and goes on without it when the provider refuses the field', async () => {
    await login()
    const ask = (effort?: 'low' | 'high') => service.ask('room', 'R', [], effort)
    const sent = () => calls.filter(call => call.url.endsWith('/responses')).map(call => { const body = JSON.parse(call.body) as { model: string; reasoning?: unknown }; return [body.model, body.reasoning] })
    await ask('low'); await ask('high')
    expect(sent()).toEqual([['gpt-9-mini', { effort: 'low' }], ['top', { effort: 'high' }]])
    calls = []
    const good = answer
    answer = () => { answer = good; return json({ error: { code: 'unknown_parameter' } }, 400) }
    expect((await ask('high')).content).toBe('Hallo Welt')
    await ask('high')
    expect(sent()).toEqual([['top', { effort: 'high' }], ['top', undefined], ['top', undefined]])
  })

  it('serves only the connected room', async () => {
    await login()
    calls = []
    await expect(service.ask('other', '', [])).rejects.toMatchObject({ status: 409 })
    await expect(service.begin('other')).rejects.toMatchObject({ status: 409 })
    await expect(service.disconnect('other')).rejects.toMatchObject({ status: 409 })
    expect(await service.status('other')).toMatchObject({ connected: false, otherRoom: true, email: null, model: null })
    expect(calls).toEqual([])
  })

  it('refuses a foreign token, a missing permission and an old code', async () => {
    claims = { nonce: 'other' }
    expect(await login()).toMatchObject({ page: 'Die Anmeldung bei ChatGPT ist ungültig.', exit: 1 })
    claims = { aud: 'someone-else' }
    expect((await login()).exit).toBe(1)
    claims = {}
    grant.scope = 'openid email'
    expect((await login()).page).toMatch(/nicht erlaubt/)
    expect(await service.status('room')).toMatchObject({ connected: false })
    const { code } = await service.begin('room')
    clock += 16 * 60_000
    await expect(service.params(code)).rejects.toMatchObject({ status: 404 })
  })

  it('refreshes once for parallel questions and stores the new pair', async () => {
    await login()
    clock += 3_600_000
    calls = []
    await Promise.all([1, 2, 3].map(() => service.ask('room', '', [])))
    expect(calls.filter(call => call.url.endsWith('/oauth/token')).map(call => new URLSearchParams(call.body).get('refresh_token'))).toEqual(['refresh-0'])
    expect(await readFile(join(dir, 'session.json'), 'utf8')).toMatch(/refresh-1/)
  })

  it('keeps the session on a temporary failure and ends it on a final one', async () => {
    await login()
    clock += 3_600_000
    refresh = () => json({}, 500)
    await expect(service.ask('room', '', [])).rejects.toMatchObject({ status: 503 })
    expect(await service.status('room')).toMatchObject({ connected: true })
    refresh = () => json({ error: 'invalid_grant' }, 400)
    await expect(service.ask('room', '', [])).rejects.toMatchObject({ status: 409 })
    expect(await service.status('room')).toMatchObject({ connected: false, needsLogin: true })
    // The next sign-in reuses the registration.
    const again = await login()
    expect(again.url.searchParams.get('client_id')).toBe('oaiapp_1')
    expect(again.url.searchParams.has('agent_name_hint')).toBe(false)
    expect(await service.status('room')).toMatchObject({ connected: true, needsLogin: false })
  })

  it('rejects another account on a known registration and accepts it as a new one', async () => {
    await login()
    claims = { sub: 'user-2', email: 'b@example.com' }
    expect((await login()).page).toMatch(/--neu/)
    expect(await service.status('room')).toMatchObject({ email: 'a@example.com' })
    expect((await login('room', { args: ['--neu'], clientId: 'oaiapp_2' })).exit).toBe(0)
    expect(await service.status('room')).toMatchObject({ email: 'b@example.com' })
  })

  it('pauses at the usage limit, also when it arrives inside the stream', async () => {
    await login()
    answer = () => sse({ type: 'response.failed', response: { error: { code: 'subscription_sharing_usage_limit_exceeded', message: 'x' } } })
    await expect(service.ask('room', '', [])).rejects.toMatchObject({ status: 429 })
    calls = []
    await expect(service.ask('room', '', [])).rejects.toMatchObject({ status: 429 })
    expect(calls).toEqual([])
    expect(await service.status('room')).toMatchObject({ connected: true, limited: true })
    clock += 16 * 60_000
    answer = () => sse(delta('Ok'), { type: 'response.completed' })
    expect((await service.ask('room', '', [])).content).toBe('Ok')
  })

  it('never passes on an unfinished answer', async () => {
    await login()
    answer = () => sse(delta('Halb'))
    await expect(service.ask('room', '', [])).rejects.toMatchObject({ status: 502 })
    answer = () => sse(delta('Halb'), { type: 'response.incomplete' })
    await expect(service.ask('room', '', [])).rejects.toMatchObject({ status: 502 })
  })

  it('renews an unused session and removes all tokens when disconnected', async () => {
    await login()
    calls = []
    await service.renew()
    expect(calls).toEqual([])
    clock += 8 * 86_400_000
    await service.renew()
    expect(calls.map(call => call.url)).toEqual(['https://auth.openai.com/api/accounts/oauth/token'])
    expect(await service.disconnect('room')).toEqual({ revoked: true })
    expect(calls.at(-1)!.body).toContain('token=refresh-1')
    expect(await readFile(join(dir, 'session.json'), 'utf8')).not.toMatch(/access-|refresh-\d/)
    expect(await service.status('room')).toMatchObject({ connected: false, otherRoom: false })
  })
})
