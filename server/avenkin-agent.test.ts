import { afterEach, beforeEach, it, vi } from 'vitest'
import assert from 'node:assert/strict'
import { agentAccessConfigured, agentToolsFor, callAgentTool } from './avenkin-agent.js'

type Job = { id: string; target: string; dispatch_state: string; issue_id: string | null; room: string; fingerprint: string; created_at: Date }
const jobs: Job[] = []
type Run = { id: number; display_title: string; status: string; conclusion: string | null }
let runs: Run[] = []
let runJobs: { id: number; name: string; conclusion: string }[] = []
let log = ''
let posts = 0
let readStatus = 200
let postStatus = 204
const room = 'owner-room'
async function query(sql: string, values: unknown[] = []) {
  if (sql.includes('pg_advisory_xact_lock')) return { rows: [] }
  if (sql.includes('count(*)')) return { rows: [{ count: String(jobs.length) }] }
  if (sql.startsWith('INSERT')) {
    const [id, r, fingerprint, target, issue] = values as string[]
    const job = { id, room: r, fingerprint, target, dispatch_state: 'submitting', issue_id: issue, created_at: new Date() }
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
  return { rows: jobs.filter(j => j.room === values[0]).reverse() }
}
vi.mock('./database.js', () => ({
  databaseConfigured: () => true,
  databaseQuery: (...args: [string, unknown[]]) => query(...args),
  databaseTransaction: (fn: (q: typeof query) => unknown) => fn(query),
}))
beforeEach(() => {
  jobs.length = 0; runs = []; runJobs = []; log = ''; posts = 0; readStatus = 200; postStatus = 204
  for (const [k, v] of Object.entries({ AVENKIN_AGENT_ROOM_ID: room, GITHUB_ADMIN_TOKEN: 'test-token', AVENKIN_PAPERCLIP_URL: 'http://paperclip:3100', AVENKIN_PAPERCLIP_TOKEN: 'test-token', AVENKIN_PAPERCLIP_COMPANY_ID: 'company', AVENKIN_OPENCODE_AGENT_ID: 'coder', AVENKIN_HERMES_AGENT_ID: '' })) vi.stubEnv(k, v)
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    assert.match(url, /^https:\/\/api\.github\.com\/repos\/aboubasem1\/project-life-mobile\/actions\//)
    if (init?.method === 'POST') {
      posts += 1
      if (postStatus === 0) throw new Error('timeout')
      if (postStatus !== 204) return Response.json({ message: 'no' }, { status: postStatus })
      const { ref, inputs } = JSON.parse(String(init.body))
      assert.equal(ref, 'main')
      assert.match(inputs.request_id, /^chg-[a-z0-9-]{8,64}$/)
      runs.unshift({ id: posts, display_title: 'AI change ' + inputs.request_id, status: 'queued', conclusion: null })
      return new Response(null, { status: 204 })
    }
    if (readStatus !== 200) return Response.json({ message: 'no' }, { status: readStatus })
    if (url.endsWith('/logs')) return new Response(log)
    return Response.json(url.endsWith('/jobs') ? { jobs: runJobs } : { workflow_runs: runs })
  }))
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })
const submit = (brief = 'Größere Schrift in der Navigation') => callAgentTool(room, 'lifeos_agent_submit', { target: 'opencode', brief, confirmed: true })
const latest = async () => await callAgentTool(room, 'lifeos_agent_status', { job_id: 'latest' }) as { status: string; message: string; answer?: string }
const finish = (conclusion: string, ...ended: [string, string][]) => {
  Object.assign(runs[0], { status: 'completed', conclusion })
  runJobs = ended.map(([name, end], id) => ({ id, name, conclusion: end }))
}

it('fails closed outside the configured owner, without confirmation, for private data and unknown agents', async () => {
  assert.equal(agentAccessConfigured('other'), false)
  assert.deepEqual(agentToolsFor('other'), [])
  await callAgentTool('other', 'lifeos_agent_submit', { target: 'opencode', brief: 'X', confirmed: true })
  await callAgentTool(room, 'lifeos_agent_submit', { target: 'opencode', brief: 'X', confirmed: false })
  await callAgentTool(room, 'lifeos_agent_submit', { target: 'hermes', brief: 'X', confirmed: true })
  for (const brief of ['Schreib an max@example.com', 'Ruf 0171 2345678 an']) assert.ok('error' in await submit(brief))
  assert.equal(posts, 0)
  assert.equal(jobs.length, 0)
  const tool = agentToolsFor(room).find(item => item.name === 'lifeos_agent_submit')
  assert.deepEqual((tool?.inputSchema.properties as { target: { enum: string[] } }).target.enum, ['opencode'])
})
it('says why GitHub cannot be used and sends nothing', async () => {
  const check = async () => (await callAgentTool(room, 'lifeos_agent_list', { check: true }) as { github: string }).github
  assert.equal(await check(), 'connected')
  for (const [status, state] of [[401, 'token_invalid'], [403, 'token_rights'], [404, 'token_rights'], [500, 'unavailable']] as const) {
    readStatus = status
    assert.equal(await check(), state)
    assert.ok('error' in await submit())
  }
  vi.stubEnv('GITHUB_ADMIN_TOKEN', '')
  assert.equal(await check(), 'token_missing')
  assert.match((await submit() as { error: string }).error, /Token fehlt/)
  assert.equal(posts, 0)
  assert.equal(jobs.length, 0)
})
it('starts once, follows the run and enforces the rolling quota', async () => {
  const first = await submit()
  assert.ok('dispatch_state' in first && first.dispatch_state === 'submitted')
  await submit()
  assert.equal(posts, 1)
  assert.equal((await latest()).status, 'queued')
  runs[0].status = 'in_progress'
  assert.equal((await latest()).status, 'in_progress')
  log = '2026-12-28T08:00:00.1Z AGENT_SAYS: Schrift ist größer.\n2026-12-28T08:00:00.2Z - Unsicher: nichts\n2026-12-28T08:00:00.3Z TOOL_EVENTS: 3\n'
  finish('success', ['change', 'success'], ['check', 'success'], ['publish', 'success'])
  const done = await latest()
  assert.equal(done.status, 'ready_for_review')
  assert.match(done.message, /^groessere schrift in der navigation: /)
  assert.equal(done.answer, 'Schrift ist größer.\n- Unsicher: nichts')
  for (let i = 0; i < 4; i++) await submit('Task ' + i)
  assert.ok('error' in await submit('Sixth'))
  assert.equal(posts, 5)
})
it('tells answers, rejected changes and unfinished work apart', async () => {
  await submit()
  finish('success', ['change', 'success'], ['check', 'skipped'], ['publish', 'skipped'])
  assert.equal((await latest()).status, 'answered')
  finish('failure', ['change', 'success'], ['check', 'failure'], ['publish', 'skipped'])
  assert.match((await latest()).message, /Prüfung/)
  finish('failure', ['change', 'failure'])
  const list = await callAgentTool(room, 'lifeos_agent_list', {}) as { jobs: { status: string; message: string }[] }
  assert.equal(list.jobs[0].status, 'failed')
  assert.match(list.jobs[0].message, /nicht fertig/)
})
it('releases a refused job and clears up an unclear one without sending twice', async () => {
  postStatus = 403
  assert.ok('error' in await submit())
  assert.equal(jobs.length, 0)
  postStatus = 0
  const unclear = await submit()
  assert.ok('dispatch_state' in unclear && unclear.dispatch_state === 'uncertain')
  await submit()
  assert.equal(posts, 2)
  assert.equal((await latest()).status, 'queued')
  jobs[0].created_at = new Date(Date.now() - 180_000)
  assert.equal((await latest()).status, 'not_started')
  runs = [{ id: 9, display_title: 'AI change ' + jobs[0].issue_id, status: 'in_progress', conclusion: null }]
  assert.equal((await latest()).status, 'in_progress')
})

it('keeps idea reviews off GitHub and assigns only confirmed analysis to Hermes', async () => {
  const brief = 'Hey YO. Ich hab da ’ne Produkt-Idee'
  for (const spoken of [brief, "Ich hab da 'ne Idee", 'Bitte prüfe folgende Geschäftsidee',
    'Kannst du bitte meine Idee bewerten?', 'Challenger: Prüfe diese Produktidee']) {
    assert.ok('error' in await submit(spoken))
  }
  assert.equal(posts, 0)
  assert.equal(jobs.length, 0)
  vi.stubEnv('AVENKIN_HERMES_AGENT_ID', 'reviewer')
  const issued: {description:string; assigneeAgentId:string}[] = []
  vi.stubGlobal('fetch', async (url:string, init: RequestInit) => {
    if (url.endsWith('/agents')) return Response.json([{id:'reviewer', status:'idle'}])
    if (!url.endsWith('/issues')) throw Error('unexpected network call')
    issued.push(JSON.parse(String(init.body)))
    return Response.json({id:'job-1'})
  })
  const review = (confirmed:boolean) => callAgentTool(room, 'lifeos_agent_submit', {target:'hermes', brief, confirmed})
  assert.ok('error' in await review(false))
  assert.equal(issued.length, 0)
  await review(true)
  assert.equal(issued.length, 1)
  assert.equal(issued[0].assigneeAgentId, 'reviewer')
  assert.match(issued[0].description, /Rolle Challenger/)
  assert.match(issued[0].description, /Do not merge/)
  assert.equal(posts, 0)
})
