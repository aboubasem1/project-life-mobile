import { afterEach, beforeEach, it, vi } from 'vitest'
import assert from 'node:assert/strict'
import { agentAccessConfigured, agentToolsFor, callAgentTool } from './avenkin-agent.js'

type Job = { id: string; target: string; dispatch_state: string; issue_id: string | null; room: string; fingerprint: string }
const jobs: Job[] = []
let posts = 0
let agentStatus = 'idle'
let postFails = false
let postStatus = 200
const room = 'owner-room'
async function query(sql: string, values: unknown[] = []) {
  if (sql.includes('pg_advisory_xact_lock')) return { rows: [] }
  if (sql.includes('count(*)')) return { rows: [{ count: String(jobs.length) }] }
  if (sql.startsWith('INSERT')) {
    const [id, r, fingerprint, target] = values as string[]
    const job = { id, room: r, fingerprint, target, dispatch_state: 'submitting', issue_id: null }
    jobs.push(job)
    return { rows: [{ ...job }] }
  }
  if (sql.startsWith('DELETE')) {
    jobs.splice(jobs.findIndex(j => j.id === values[0]), 1)
    return { rows: [] }
  }
  if (sql.startsWith('UPDATE')) {
    const submitted = sql.includes("'submitted'")
    const job = jobs.find(j => j.id === values[submitted ? 1 : 0])!
    job.dispatch_state = submitted ? 'submitted' : 'uncertain'
    if (submitted) job.issue_id = String(values[0])
    return { rows: [] }
  }
  if (sql.includes('fingerprint=$2')) return { rows: jobs.filter(j => j.room === values[0] && j.fingerprint === values[1]) }
  if (sql.includes('id=$1 AND room_id=$2')) return { rows: jobs.filter(j => j.id === values[0] && j.room === values[1]) }
  return { rows: jobs.filter(j => j.room === values[0]) }
}
vi.mock('./database.js', () => ({
  databaseConfigured: () => true,
  databaseQuery: (...args: [string, unknown[]]) => query(...args),
  databaseTransaction: (fn: (q: typeof query) => unknown) => fn(query),
}))
beforeEach(() => {
  jobs.length = 0; posts = 0; agentStatus = 'idle'; postFails = false; postStatus = 200
  for (const [k,v] of Object.entries({ AVENKIN_AGENT_ROOM_ID: room, AVENKIN_PAPERCLIP_URL: 'https://paperclip.example', AVENKIN_PAPERCLIP_TOKEN: 'test-token', AVENKIN_PAPERCLIP_COMPANY_ID: 'company', AVENKIN_OPENCODE_AGENT_ID: 'coder', AVENKIN_HERMES_AGENT_ID: '' })) vi.stubEnv(k,v)
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    assert.equal(init?.redirect, 'error')
    if (url.endsWith('/agents')) return Response.json([{ id: 'coder', status: agentStatus }])
    if (init?.method === 'POST') {
      posts += 1
      const body = JSON.parse(String(init.body))
      assert.equal(body.assigneeAgentId, 'coder')
      assert.equal(body.status, 'todo')
      assert.match(body.description, /Do not merge, deploy/)
      if (postFails) throw new Error('timeout')
      return Response.json({ id: 'issue-1' }, { status: postStatus })
    }
    return Response.json({ id: 'issue-1', companyId: 'company', status: 'done' })
  }))
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })
const submit = (brief = 'Fix a small UI bug') => callAgentTool(room, 'lifeos_agent_submit', { target: 'opencode', brief, confirmed: true })

it('fails closed outside the configured owner, without confirmation or for paused agents', async () => {
  assert.equal(agentAccessConfigured('other'), false)
  assert.equal(agentAccessConfigured(room), true)
  await callAgentTool('other', 'lifeos_agent_submit', { target: 'opencode', brief: 'X', confirmed: true })
  await callAgentTool(room, 'lifeos_agent_submit', { target: 'opencode', brief: 'X', confirmed: false })
  agentStatus = 'paused'
  await submit()
  assert.equal(posts, 0)
  assert.equal(jobs.length, 0)
})
it('offers only connected agents', () => {
  const submitTool = agentToolsFor(room).find(tool => tool.name === 'lifeos_agent_submit')
  assert.deepEqual((submitTool?.inputSchema.properties as { target: { enum: string[] } }).target.enum, ['opencode'])
  assert.deepEqual(agentToolsFor('other'), [])
})
it('allows plain HTTP only for the private Paperclip container', () => {
  for (const [url, allowed] of [['http://paperclip:3100', true], ['http://paperclip.example', false], ['http://paperclip:80', false], ['http://user@paperclip:3100', false]] as const) {
    vi.stubEnv('AVENKIN_PAPERCLIP_URL', url)
    assert.equal(agentAccessConfigured(room), allowed, url)
  }
})
it('releases the reservation only when Paperclip clearly refused', async () => {
  postStatus = 403
  assert.ok('error' in await submit())
  assert.equal(jobs.length, 0)
  postStatus = 500
  const unclear = await submit()
  assert.ok('dispatch_state' in unclear && unclear.dispatch_state === 'uncertain')
  assert.equal(jobs.length, 1)
})
it('submits once, reports real state and enforces the rolling quota', async () => {
  const first = await submit()
  assert.ok('job_id' in first)
  assert.equal(first.dispatch_state, 'submitted')
  assert.deepEqual(await submit(), first)
  assert.equal(posts, 1)
  const status = await callAgentTool(room, 'lifeos_agent_status', { job_id: first.job_id })
  assert.equal('status' in status && status.status, 'done')
  for (let i=0;i<4;i++) await submit('Task ' + i)
  assert.ok('error' in await submit('Sixth'))
  assert.equal(posts, 5)
})
it('never automatically retries an ambiguous external write', async () => {
  postFails = true
  const result = await submit()
  assert.ok('dispatch_state' in result && result.dispatch_state === 'uncertain')
  postFails = false
  const duplicate = await submit()
  assert.ok('dispatch_state' in duplicate && duplicate.dispatch_state === 'uncertain')
  assert.equal(posts, 1)
})

it('checks readiness and quota without starting work, and resolves latest within the room', async () => {
  const check = () => callAgentTool(room, 'lifeos_agent_list', { check: true })
  assert.deepEqual(await check(), { paperclip: 'connected', remaining: 5, targets: [{ target: 'opencode', ready: true }] })
  agentStatus = 'paused'
  assert.deepEqual(await check(), { paperclip: 'connected', remaining: 5, targets: [{ target: 'opencode', ready: false }] })
  assert.equal(posts, 0)
  assert.equal(jobs.length, 0)
  agentStatus = 'idle'
  await submit()
  const status = await callAgentTool(room, 'lifeos_agent_status', { job_id: 'latest' })
  assert.equal('status' in status && status.status, 'done')
  assert.equal(posts, 1)
})
