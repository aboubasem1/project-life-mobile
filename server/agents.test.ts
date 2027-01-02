import { createHash, randomUUID } from 'node:crypto'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const url = process.env.JO_TEST_DATABASE_URL
if (url) process.env.DATABASE_URL = url

import { closeDatabase, databaseQuery } from './database.ts'
import { allowedRedirect, decodeClient, encodeClient } from './agent-oauth.ts'
import { visibleTo } from './memory-mcp.ts'
import { handleSyncRequest } from './sync-router.ts'
import { proposalToKnowledge, splitMemories } from '../projectdashboardv1/src/lib/agents.ts'

const origin = 'https://life.test'
const redirect = 'https://claude.ai/api/mcp/auth_callback'
const rights = { canPropose: true, allowPrivate: false, areas: null }
const knowledge = [
  { id: 'cool', title: 'Kühlkonzept', summary: 'Sechs Stunden unter 8 Grad', content: 'Voller Text', lifeArea: 'work', updatedAt: '2026-12-26T00:00:00Z' },
  { id: 'song', title: 'Kühlkonzept Musik', summary: 'Beat', lifeArea: 'creativity', updatedAt: '2026-12-26T00:00:00Z' },
  { id: 'sleep', title: 'Kühlkonzept Schlafprotokoll', summary: 'GEHEIMWERT', lifeArea: 'health', updatedAt: '2026-12-26T00:00:00Z' },
  { id: 'loose', title: 'Kühlkonzept ohne Bereich', summary: 'GEHEIMWERT', updatedAt: '2026-12-26T00:00:00Z' },
]

describe('agent rules', () => {
  it('sends a sign-in only to known apps and local programs', () => {
    for (const good of [redirect, 'https://claude.com/api/mcp/auth_callback', 'https://chatgpt.com/connector/oauth/abc', 'https://chatgpt.com/connector_platform_oauth_redirect', 'http://localhost:8123/callback', 'http://127.0.0.1/cb']) {
      expect(allowedRedirect(good), good).toBe(true)
    }
    for (const bad of ['https://evil.test/api/mcp/auth_callback', 'https://claude.ai.evil.test/api/mcp/auth_callback', 'https://claude.ai/other', 'https://claude.ai@evil.test/api/mcp/auth_callback', 'http://claude.ai/api/mcp/auth_callback', 'https://chatgpt.com/share/x', 'http://localhost.evil.test/', 'javascript:alert(1)', 'x', null]) {
      expect(allowedRedirect(bad), String(bad)).toBe(false)
    }
    expect(decodeClient(encodeClient({ name: 'Claude', redirects: [redirect] }))).toEqual({ name: 'Claude', redirects: [redirect] })
    expect(decodeClient(encodeClient({ name: 'Claude', redirects: ['https://evil.test/'] }))).toBeNull()
    expect(decodeClient('lc_broken')).toBeNull()
  })
  it('hides private entries and other areas', () => {
    const docs = knowledge.map(item => ({ content: '', source: '', topics: [], tags: [], ...item }))
    expect(visibleTo({ allow_private: false, areas: null }, docs).map(doc => doc.id)).toEqual(['cool', 'song'])
    expect(visibleTo({ allow_private: false, areas: ['work', 'health'] }, docs).map(doc => doc.id)).toEqual(['cool'])
    expect(visibleTo({ allow_private: true, areas: ['health'] }, docs).map(doc => doc.id)).toEqual(['sleep'])
    expect(visibleTo({ allow_private: true, areas: null }, docs)).toHaveLength(4)
  })
  it('splits pasted memories and marks accepted ones as unverified', () => {
    expect(splitMemories('- Mag Tee\n- Mag Tee\n2) Wohnt am See\n\n')).toEqual(['Mag Tee', 'Wohnt am See'])
    expect(splitMemories('Erster\nAbsatz\r\n\r\nZweiter')).toEqual(['Erster\nAbsatz', 'Zweiter'])
    expect(proposalToKnowledge({ id: 'p', agent: 'Claude', title: 'T', content: 'C', source: '', createdAt: '' }, undefined, 'now'))
      .toMatchObject({ id: 'proposal-p', source: 'Vorschlag von Claude', evidenceStatus: 'unverified', lifeArea: undefined })
  })
})

describe.skipIf(!url)('agents with database', () => {
  let roomId = ''
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Answer = { status: number; body: any; headers: Headers; text: string }
  async function send(path: string, init: RequestInit = {}): Promise<Answer> {
    const response = await handleSyncRequest(new Request(`${origin}${path}`, init))
    const text = await response.text()
    let body = null
    try { body = JSON.parse(text) } catch { /* page */ }
    return { status: response.status, body, headers: response.headers, text }
  }
  const owner = (path: string, body?: unknown, token = `${roomId}-token`) => send(`/api/agents${path}`, {
    method: body === undefined ? 'GET' : 'POST', headers: { Authorization: `Bearer ${token}`, 'X-Life-Os-Room': roomId }, body: body === undefined ? undefined : JSON.stringify(body),
  })
  const rpc = (token: string, method: string, params?: unknown) => send('/api/mcp', {
    method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  const tool = async (token: string, name: string, args: unknown) => (await rpc(token, 'tools/call', { name, arguments: args })).body
  const form = (values: Record<string, string>) => send('/api/oauth/token', { method: 'POST', body: new URLSearchParams(values) })
  const verifier = 'v'.repeat(50)
  const challenge = createHash('sha256').update(verifier).digest('base64url')

  async function start(callback = redirect) {
    const client = (await send('/api/oauth/register', { method: 'POST', body: JSON.stringify({ client_name: '<b>Claude</b>', redirect_uris: [callback] }) })).body.client_id as string
    const query = new URLSearchParams({ response_type: 'code', client_id: client, redirect_uri: callback, code_challenge: challenge, code_challenge_method: 'S256', state: 'st', resource: `${origin}/api/mcp` })
    const shown = await send(`/api/oauth/authorize?${query}`)
    return { client, shown, code: /class="code">([A-Z0-9-]+)</.exec(shown.text)![1], secret: /k="([^"]+)"/.exec(shown.text)![1] }
  }
  const poll = (secret: string) => send('/api/oauth/status', { method: 'POST', body: JSON.stringify({ secret }) })
  async function signIn(callback = redirect) {
    const begun = await start(callback)
    expect((await owner('/approve', { code: begun.code, ...rights })).status).toBe(200)
    const code = new URL((await poll(begun.secret)).body.redirect).searchParams.get('code')!
    return { ...begun, grant: { grant_type: 'authorization_code', client_id: begun.client, code, redirect_uri: callback, code_verifier: verifier } }
  }

  beforeEach(async () => {
    roomId = randomUUID()
    await databaseQuery(`INSERT INTO lifeos_sync_rooms (room_id, device_tokens, snapshot, created_at, updated_at) VALUES ($1, $2, $3::jsonb, now(), now())`,
      [roomId, [`${roomId}-token`], JSON.stringify({ revision: 1, updatedAt: '', entries: [], lifeOs: { knowledge } })])
  })
  afterAll(() => closeDatabase())

  it('gates shared delegation independently for Claude and ChatGPT', async () => {
    vi.stubEnv('AVENKIN_AGENT_ROOM_ID', roomId)
    vi.stubEnv('GITHUB_ADMIN_TOKEN', 'test')
    const sent: string[] = []
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      if (init?.method !== 'POST') return Response.json({ workflow_runs: [] })
      sent.push(String(init.body))
      return new Response(null, { status: 204 })
    })
    try {
      const submit = 'lifeos_agent_submit'
      const args = { target: 'opencode', brief: 'Check the navigation label', confirmed: true }
      const login = async (callback: string) => {
        const { grant } = await signIn(callback)
        const token = (await form(grant)).body.access_token
        const agents = (await owner('')).body.agents
        const id = agents[agents.length - 1].id
        return { token, enable: (enabled: boolean) => owner('/delegate', { id, enabled }) }
      }
      const a = await login(redirect)
      const b = await login('https://chatgpt.com/connector_platform_oauth_redirect')
      expect((await tool(a.token, submit, args)).error.code).toBe(-32602)
      expect((await a.enable(true)).status).toBe(200)
      expect((await rpc(a.token, 'tools/list')).text).toContain(submit)
      expect((await tool(b.token, submit, args)).error.code).toBe(-32602)
      expect((await tool(a.token, submit, { ...args, confirmed: false })).result.isError).toBe(true)
      expect((await tool(a.token, submit, { ...args, roomId })).error.code).toBe(-32602)
      const plan = 'lifeos_agent_plan'
      expect((await tool(b.token, plan, { kind: 'small_code', visibility: 'public' })).error.code).toBe(-32602)
      const route = async (kind: string, visibility: string) => JSON.parse((await tool(a.token, plan, { kind, visibility })).result.content[0].text)
      expect(await route('small_code', 'public')).toMatchObject({ target: 'opencode', dispatched: false, confirm_required: true })
      expect(await route('small_code', 'non_sensitive')).toMatchObject({ can_submit: false })
      expect(await route('knowledge', 'private')).toMatchObject({ can_submit: false })
      expect(await route('recurring', 'non_sensitive')).toMatchObject({ recommendation: 'n8n', dispatched: false })
      expect(await route('quality_check', 'public')).toMatchObject({ recommendation: 'github_actions' })
      expect(await route('architecture', 'public')).toMatchObject({ recommendation: 'current_session' })
      expect((await tool(a.token, plan, { kind: 'other', visibility: 'public', brief: 'test' })).error.code).toBe(-32602)
      expect(sent).toHaveLength(0)
      const job = JSON.parse((await tool(a.token, submit, args)).result.content[0].text)
      expect(job.dispatch_state).toBe('submitted')
      expect((await b.enable(true)).status).toBe(200)
      expect(JSON.parse((await tool(b.token, submit, args)).result.content[0].text).job_id).toBe(job.job_id)
      expect(sent).toHaveLength(1)
      expect((await tool(b.token, 'lifeos_agent_status', { job_id: job.job_id })).result.content[0].text).toContain(job.job_id)
      await a.enable(false)
      expect((await tool(a.token, 'lifeos_agent_list', {})).error.code).toBe(-32602)
      const key = await owner('/key', { name: 'Local', ...rights })
      expect((await owner('/delegate', { id: key.body.agents.at(-1).id, enabled: true })).status).toBe(404)
    } finally {
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
    }
  })

  it('shares work notes only between agents the owner allowed', async () => {
    const connect = async (name: string, share: boolean, extra = {}) => {
      const { key, agents } = (await owner('/key', { name, ...rights, ...extra })).body
      const { id } = agents.find((item: { name: string }) => item.name === name)
      if (share) expect((await owner('/share', { id, enabled: true })).status).toBe(200)
      return { key: key as string, id: id as string }
    }
    const names = async (key: string) => (await rpc(key, 'tools/list')).body.result.tools.map((item: { name: string }) => item.name).filter((name: string) => name.startsWith('swarm'))
    const read = async (key: string, args = {}) => JSON.parse((await tool(key, 'swarm_read', args)).result.content[0].text)
    const claude = await connect('Claude', true)
    const codex = await connect('Codex', true)
    const outside = await connect('Hermes', false)
    const reader = await connect('Privat', true, { allowPrivate: true })
    expect(await names(claude.key)).toEqual(['swarm_read', 'swarm_note'])
    expect(await names(outside.key)).toEqual([])
    expect(await names(reader.key)).toEqual(['swarm_read'])
    expect((await rpc(claude.key, 'initialize')).text).toContain('call swarm_read')
    expect((await rpc(outside.key, 'initialize')).text).not.toContain('swarm_read')

    const note = { project: 'LifeOS', task: 'Suche', kind: 'started', text: 'Baue die\u202E Suche um' }
    const write = async (key: string, args: unknown) => (await tool(key, 'swarm_note', args)).result
    expect((await write(claude.key, note)).content[0].text).toContain('Shared')
    expect((await write(claude.key, note)).content[0].text).toContain('already')
    expect(await read(codex.key, { project: 'lifeos' })).toMatchObject({ open: [{ agent: 'Claude', project: 'LifeOS', task: 'Suche', kind: 'started', text: 'Baue die Suche um' }], recent: [] })
    expect((await read(reader.key)).open).toHaveLength(1)
    for (const project of ['CoolPod', '%']) expect(await read(codex.key, { project })).toEqual({ open: [], recent: [] })
    for (const key of [outside.key, reader.key]) expect((await tool(key, 'swarm_note', note)).error.code).toBe(-32602)
    expect((await tool(outside.key, 'swarm_read', {})).error.code).toBe(-32602)
    for (const bad of [{ ...note, kind: 'x' }, { ...note, project: ' ' }, { ...note, task: '' }, { ...note, text: 'a'.repeat(401) }, { ...note, task: 'Neu', text: `Key ${codex.key}` }]) {
      expect((await write(codex.key, bad)).isError).toBe(true)
    }

    // A task that another agent has open is refused until it is finished, taken over or a day old.
    for (const kind of ['blocked', 'done']) {
      expect((await write(codex.key, { ...note, kind, task: 'suche' })).isError).toBe(true)
    }
    expect((await write(claude.key, { ...note, kind: 'blocked' })).isError).toBeUndefined()
    expect((await write(codex.key, { ...note, kind: 'done', takeover: true })).isError).toBe(true)
    expect((await read(codex.key)).open).toMatchObject([{ agent: 'Claude', kind: 'blocked' }])
    const refused = await write(codex.key, { ...note, task: 'suche' })
    expect(refused).toMatchObject({ isError: true, content: [{ text: expect.stringContaining('Claude has this task open') }] })
    expect((await write(claude.key, { ...note, text: 'Zweite Sitzung' })).content[0].text).toContain('another session')
    expect((await write(codex.key, { ...note, project: 'StashStation' })).isError).toBeUndefined()
    expect((await write(claude.key, { ...note, kind: 'done', text: 'PR 1' })).isError).toBeUndefined()
    await write(claude.key, { project: 'LifeOS', kind: 'learned', text: 'Tests brauchen eine Datenbank' })
    await write(claude.key, { project: 'LifeOS', kind: 'learned', text: 'Zweite Erkenntnis' })
    const after = await read(codex.key, { project: 'LifeOS' })
    expect(after.open).toEqual([])
    expect(after.recent.map((item: { kind: string }) => item.kind)).toEqual(['learned', 'learned', 'done'])
    expect((await write(codex.key, { ...note, text: 'Noch einmal' })).isError).toBeUndefined()
    expect((await write(claude.key, { ...note, text: 'Ich auch' })).isError).toBe(true)
    expect((await write(claude.key, { ...note, text: 'Ich auch', takeover: true })).isError).toBeUndefined()
    await databaseQuery(`UPDATE lifeos_swarm_notes SET created_at = created_at - interval '25 hours' WHERE room_id = $1`, [roomId])
    expect((await read(codex.key)).open).toEqual([])
    // An expired task can be started again even if the request is identical.
    expect((await write(claude.key, { ...note, text: 'Ich auch' })).content[0].text).toContain('Shared')
    expect((await write(codex.key, { ...note, kind: 'done' })).isError).toBe(true)
    const both = await Promise.all([claude.key, codex.key].map(key => write(key, { ...note, task: 'Gleichzeitig' })))
    expect(both.filter(item => item.isError)).toHaveLength(1)
    // Notes are no knowledge.
    expect((await tool(codex.key, 'memory_search', { query: 'Suche' })).result.content[0].text).toBe('[]')

    await owner('/update', { id: claude.id, ...rights, canPropose: false })
    expect(await names(claude.key)).toEqual(['swarm_read'])
    await owner('/update', { id: claude.id, ...rights, allowPrivate: true })
    expect(await names(claude.key)).toEqual(['swarm_read'])
    await databaseQuery(`DELETE FROM lifeos_swarm_notes WHERE room_id = $1 AND (agent_id <> $2 OR kind <> 'done')`, [roomId, claude.id])
    await owner('/share', { id: codex.id, enabled: false })
    expect(await names(codex.key)).toEqual([])

    await owner('/remove', { id: claude.id })
    const { notes } = (await owner('')).body
    expect(notes).toMatchObject([{ agent: 'Claude', kind: 'done' }])
    const home = roomId
    const token = `${home}-token`
    roomId = randomUUID()
    await databaseQuery(`INSERT INTO lifeos_sync_rooms (room_id, device_tokens, created_at, updated_at) VALUES ($1, $2, now(), now())`, [roomId, [token]])
    expect((await owner('/note-remove', { id: notes[0].id }, token)).body.notes).toEqual([])
    roomId = home
    expect((await owner('')).body.notes).toHaveLength(1)
    await databaseQuery(`UPDATE lifeos_swarm_notes SET created_at = now() - interval '91 days' WHERE room_id = $1`, [roomId])
    expect(await read(reader.key)).toEqual({ open: [], recent: [] })
    await databaseQuery(`UPDATE lifeos_swarm_notes SET created_at = now() WHERE room_id = $1`, [roomId])
    expect((await owner('/note-remove', { id: notes[0].id })).body.notes).toEqual([])
  })

  it('points an unknown caller to the sign-in', async () => {
    const refused = await send('/api/mcp', { method: 'POST', body: '{}' })
    expect(refused.status).toBe(401)
    const meta = /resource_metadata="https:\/\/life\.test([^"]+)"/.exec(refused.headers.get('www-authenticate')!)![1]
    const resource = (await send(meta)).body
    expect(resource).toMatchObject({ resource: `${origin}/api/mcp`, authorization_servers: [origin] })
    expect((await send('/.well-known/oauth-authorization-server')).body).toMatchObject({ issuer: origin, code_challenge_methods_supported: ['S256'] })
  })

  it('connects after approval, reads shareable entries and renews the sign-in', async () => {
    const begun = await start()
    expect(begun.shown.text).not.toContain('<b>Claude</b>')
    expect(begun.shown.headers.get('content-security-policy')).toContain("default-src 'none'")
    expect((await poll(begun.secret)).body).toEqual({ pending: true })
    expect((await owner('/request', { code: begun.code.toLowerCase() })).body.request).toEqual({ name: '<b>Claude</b>', host: 'claude.ai' })
    const { grant, client } = await signIn()
    const tokens = (await form(grant)).body
    expect(tokens).toMatchObject({ token_type: 'Bearer', expires_in: 3600 })
    expect((await form(grant)).body.error).toBe('invalid_grant')

    const token = tokens.access_token
    expect((await rpc(token, 'initialize', { protocolVersion: '2025-06-18' })).body.result.protocolVersion).toBe('2025-06-18')
    expect((await rpc(token, 'tools/list')).body.result.tools.map((item: { name: string }) => item.name)).toEqual(['memory_search', 'memory_read', 'memory_propose', 'tasks_propose'])
    const found = (await tool(token, 'memory_search', { query: 'Kühlkonzept' })).result.content[0].text
    expect(JSON.parse(found).map((item: { id: string }) => item.id).sort()).toEqual(['cool', 'song'])
    expect(found).not.toContain('GEHEIMWERT')
    expect((await tool(token, 'memory_read', { id: 'cool' })).result.content[0].text).toContain('Voller Text')
    expect((await tool(token, 'memory_read', { id: 'sleep' })).result).toEqual({ isError: true, content: [{ type: 'text', text: 'No entry with this id is available.' }] })
    expect((await rpc(tokens.refresh_token, 'ping')).status).toBe(401)

    const renew = { grant_type: 'refresh_token', client_id: client, refresh_token: tokens.refresh_token }
    const [one, two] = await Promise.all([form(renew), form(renew)])
    for (const next of [one, two]) expect((await rpc(next.body.access_token, 'ping')).status).toBe(200)
    await databaseQuery(`UPDATE lifeos_agent_tokens SET used_at = now() - interval '2 minutes' WHERE used_at IS NOT NULL`)
    expect((await form(renew)).body.error).toBe('invalid_grant')
    await databaseQuery(`UPDATE lifeos_agent_tokens SET expires_at = now() - interval '1 second' WHERE kind = 'access'`)
    expect((await rpc(token, 'ping')).status).toBe(401)
  })

  it('refuses stolen, foreign and denied sign-ins', async () => {
    const { grant } = await signIn()
    expect((await form({ ...grant, code_verifier: 'x'.repeat(50) })).body.error).toBe('invalid_grant')
    expect((await form(grant)).body.error).toBe('invalid_grant')
    const other = encodeClient({ name: 'Other', redirects: [redirect] })
    expect((await form({ ...(await signIn()).grant, client_id: other })).body.error).toBe('invalid_grant')
    const begun = await start()
    expect((await owner('/approve', { code: begun.code, ...rights }, 'wrong')).status).toBe(403)
    await owner('/deny', { code: begun.code })
    expect((await poll(begun.secret)).body.redirect).toBe(`${redirect}?state=st&error=access_denied`)
    expect((await owner('/approve', { code: begun.code, ...rights })).status).toBe(404)
    expect((await send(`/api/oauth/authorize?client_id=${encodeURIComponent(begun.client)}&redirect_uri=https://evil.test/`)).status).toBe(400)
    expect((await send('/api/oauth/register', { method: 'POST', body: JSON.stringify({ redirect_uris: ['https://evil.test/'] }) })).status).toBe(400)
  })

  it('keeps proposed tasks with their steps until the owner decides', async () => {
    const { key } = (await owner('/key', { name: 'Claude', ...rights })).body
    const plan = { project: 'Health', goal: 'Werte automatisch', steps: [{ title: 'Waage\n testen', note: 'Play\u202E tippen', minutes: 5, evil: 1 }, { title: 'Schritte' }] }
    expect((await tool(key, 'tasks_propose', plan)).result.content[0].text).toContain('wait')
    expect((await tool(key, 'tasks_propose', plan)).result.content[0].text).toContain('already')
    const { proposals } = (await owner('')).body
    expect(proposals).toHaveLength(1)
    expect(proposals[0]).toMatchObject({ title: 'Health', content: 'Werte automatisch' })
    expect(proposals[0].steps).toEqual([{ title: 'Waage testen', note: 'Play tippen', minutes: 5 }, { title: 'Schritte' }])
    for (const steps of [[], 'x', [{ note: 'ohne Titel' }], Array.from({ length: 13 }, () => ({ title: 'a' }))]) {
      expect((await tool(key, 'tasks_propose', { project: 'P', steps })).result.isError).toBe(true)
    }
    const reader = (await owner('/key', { name: 'Leser', ...rights, canPropose: false })).body.key
    expect((await tool(reader, 'tasks_propose', plan)).error.code).toBe(-32602)
    expect((await owner('/decide', { id: proposals[0].id, decision: 'accepted' })).body.proposals).toEqual([])
  })

  it('keeps proposals waiting for the owner and never lets an agent decide', async () => {
    const { key, agents } = (await owner('/key', { name: 'Hermes', ...rights })).body
    const proposal = { title: 'Lieferant', content: 'Liefert\u202E dienstags' }
    expect((await tool(key, 'memory_propose', proposal)).result.content[0].text).toContain('waits')
    expect((await tool(key, 'memory_propose', proposal)).result.content[0].text).toContain('already')
    const { proposals } = (await owner('')).body
    expect(proposals).toHaveLength(1)
    expect(proposals[0]).toMatchObject({ agent: 'Hermes', title: 'Lieferant', content: 'Liefert dienstags' })
    expect((await tool(key, 'memory_search', { query: 'Lieferant' })).result.content[0].text).toBe('[]')
    expect((await owner('/decide', { id: proposals[0].id, decision: 'accepted' }, key)).status).toBe(403)
    expect((await owner('/decide', { id: proposals[0].id, decision: 'rejected' })).body.proposals).toEqual([])
    expect((await tool(key, 'memory_propose', proposal)).result.content[0].text).toContain('already')

    await owner('/update', { id: agents[0].id, canPropose: false, allowPrivate: true, areas: ['health'] })
    expect((await tool(key, 'memory_propose', { title: 'a', content: 'b' })).error.code).toBe(-32602)
    expect(JSON.parse((await tool(key, 'memory_search', { query: 'Kühlkonzept' })).result.content[0].text).map((item: { id: string }) => item.id)).toEqual(['sleep'])
    expect((await owner('/update', { id: agents[0].id, canPropose: false, allowPrivate: true, areas: [] })).status).toBe(422)
    await owner('/remove', { id: agents[0].id })
    expect((await rpc(key, 'ping')).status).toBe(401)
  })

  it('removes a deleted entry from the search even when an old device still sends it', async () => {
    const { key } = (await owner('/key', { name: 'Hermes', ...rights })).body
    const push = (lifeOs: unknown) => send('/api/sync/push', { method: 'POST', body: JSON.stringify({ roomId, deviceToken: `${roomId}-token`, snapshot: { revision: 1, updatedAt: '2026-12-26T00:00:00Z', entries: [], lifeOs } }) })
    const found = async () => JSON.parse((await tool(key, 'memory_search', { query: 'Kühlkonzept' })).result.content[0].text).map((item: { id: string }) => item.id)
    const indexed = async () => (await databaseQuery<{ id: string }>('SELECT knowledge_id AS id FROM lifeos_knowledge_documents WHERE room_id = $1 ORDER BY 1', [roomId])).rows.map(row => row.id)
    expect((await push({ version: 1, knowledge, note: 1 })).status).toBe(200)
    expect(await indexed()).toContain('cool')
    expect((await push({ version: 1, knowledge: [], deleted: { 'knowledge:cool': '2026-12-26T01:00:00.000Z' } })).status).toBe(200)
    expect((await push({ version: 1, knowledge, note: 2 })).status).toBe(200)
    expect(await found()).toEqual(['song'])
    expect(await indexed()).toEqual(['loose', 'sleep', 'song'])
  })

  it('imports pasted memories once and separates rooms', async () => {
    expect((await owner('/import', { origin: 'ChatGPT', items: ['Mag Tee', 'mag  tee', 'Wohnt am See'] })).body.added).toBe(2)
    const { proposals } = (await owner('/import', { origin: 'ChatGPT', items: ['Mag Tee'] })).body
    expect(proposals).toHaveLength(2)
    const token = `${roomId}-token`
    const old = roomId
    roomId = randomUUID()
    await databaseQuery(`INSERT INTO lifeos_sync_rooms (room_id, device_tokens, created_at, updated_at) VALUES ($1, $2, now(), now())`, [roomId, [token]])
    expect((await owner('/decide', { id: proposals[0].id, decision: 'accepted' }, token)).body.proposals).toEqual([])
    roomId = old
    expect((await owner('')).body.proposals).toHaveLength(2)
  })
})
