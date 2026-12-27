import { afterEach, beforeEach, it, vi } from 'vitest'
import assert from 'node:assert/strict'
import { agentAccessConfigured, callAgentTool } from './avenkin-agent.js'

type Job = { id: string; target: string; dispatch_state: string; issue_id: string | null; room: string; fingerprint: string }
const jobs: Job[] = []
let posts = 0
let agentStatus = 'idle'
let postFails = false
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
  jobs.length = 0; posts = 0; agentStatus = 'idle'; postFails = false
  for (const [k,v] of Object.entries({ AVENKIN_AGENT_ROOM_ID: room, AVENKIN_PAPERCLIP_URL: 'https://paperclip.example', AVENKIN_PAPERCLIP_TOKEN: 'test-token', AVENKIN_PAPERCLIP_COMPANY_ID: 'company', AVENKIN_OPENCODE_AGENT_ID: 'coder', AVENKIN_HERMES_AGENT_ID: '', GITHUB_ADMIN_TOKEN: '' })) vi.stubEnv(k,v)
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
      return Response.json({ id: 'issue-1' })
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

it('starts OpenCode through the existing GitHub workflow when Paperclip has no agent', async () => {
  vi.stubEnv('AVENKIN_PAPERCLIP_URL', '')
  assert.equal(agentAccessConfigured(room), false)
  vi.stubEnv('GITHUB_ADMIN_TOKEN', 'test-token')
  assert.equal(agentAccessConfigured('other'), false)
  const runs: object[] = []
  let reads = 0, sent = 0, reachable = false
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    assert.match(url, /^https:\/\/api\.github\.com\/repos\/aboubasem1\/project-life-mobile\/actions\/workflows\/ai-change\.yml\//)
    if (!reachable) return Response.json({ message: 'Bad credentials' }, { status: 401 })
    if (init?.method !== 'POST') { reads += 1; return Response.json({ workflow_runs: runs }) }
    sent += 1
    const { ref, inputs } = JSON.parse(String(init.body))
    assert.equal(ref, 'main')
    assert.match(inputs.request_id, /^chg-[a-z0-9-]{8,64}$/)
    assert.deepEqual(Object.keys(inputs), ['request_id', 'task', 'viewport', 'page_url'])
    runs.push({ display_title: 'AI change ' + inputs.request_id, status: 'in_progress', conclusion: null })
    return new Response(null, { status: 204 })
  }))
  assert.ok('error' in await submit())
  assert.equal(jobs.length, 0)
  reachable = true
  const first = await submit('Größere Schrift in der Navigation unten, bitte überall gleich')
  assert.ok('name' in first && first.name === 'groessere schrift in der navigation unte')
  await submit('Größere Schrift in der Navigation unten, bitte überall gleich')
  await submit('Zweiter Auftrag')
  assert.equal(sent, 2)
  assert.ok('error' in await callAgentTool(room, 'lifeos_agent_submit', { target: 'hermes', brief: 'X', confirmed: true }))
  Object.assign(runs[0], { status: 'completed', conclusion: 'success' })
  Object.assign(runs[1], { status: 'completed', conclusion: 'failure' })
  reads = 0
  const list = await callAgentTool(room, 'lifeos_agent_list', {})
  assert.ok('jobs' in list)
  assert.deepEqual(list.jobs?.map(job => 'status' in job && job.status), ['ready_for_review', 'failed'])
  assert.equal(reads, 1)
})
