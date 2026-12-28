import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const url = process.env.JO_TEST_DATABASE_URL
if (url) process.env.DATABASE_URL = url

import { closeDatabase, databaseQuery, ensureDatabaseSchema } from './database.ts'
import { callAgentTool } from './avenkin-agent.ts'
import { handleAvenkin, revokeAvenkinAccess } from './avenkin.ts'
import { makeAvenkinToken } from '../projectdashboardv1/src/lib/avenkin.ts'

// Real SQL: the reservation, the unique key and the loop guard must also hold for parallel calls.
describe.skipIf(!url)('agent jobs in Postgres', () => {
  const room = randomUUID()
  const runs: { id: number; display_title: string; status: string; conclusion: null }[] = []
  const submit = (brief: string) => callAgentTool(room, 'lifeos_agent_submit', { target: 'opencode', brief, confirmed: true })

  beforeAll(async () => {
    vi.stubGlobal('fetch', async (_: string, init?: RequestInit) => {
      if (init?.method !== 'POST') return Response.json({ workflow_runs: runs })
      runs.push({ id: runs.length, display_title: 'AI change ' + JSON.parse(String(init.body)).inputs.request_id, status: 'in_progress', conclusion: null })
      return new Response(null, { status: 204 })
    })
    vi.stubEnv('AVENKIN_AGENT_ROOM_ID', room)
    vi.stubEnv('GITHUB_ADMIN_TOKEN', 'test')
    await ensureDatabaseSchema()
    await databaseQuery('INSERT INTO lifeos_sync_rooms(room_id, created_at, updated_at) VALUES($1, now(), now())', [room])
  })
  afterAll(async () => {
    await databaseQuery('DELETE FROM lifeos_sync_rooms WHERE room_id=$1', [room])
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    await closeDatabase()
  })

  it('sends parallel repeats once and stops a loop at 100 jobs', async () => {
    const repeats = await Promise.all([1, 2, 3].map(() => submit('Same brief')))
    expect(new Set(repeats.map(job => 'job_id' in job && job.job_id)).size).toBe(1)
    expect(runs).toHaveLength(1)
    await databaseQuery(`INSERT INTO lifeos_avenkin_agent_jobs(id,room_id,fingerprint,target,dispatch_state,created_at)
      SELECT gen_random_uuid(), $1, 'old ' || n, 'opencode', 'submitted', now() - interval '1 hour' FROM generate_series(1,95) n`, [room])
    const more = await Promise.all([1, 2, 3, 4, 5, 6].map(n => submit('Brief ' + n)))
    expect(more.filter(job => 'job_id' in job)).toHaveLength(4)
    expect(runs).toHaveLength(5)
    const list = await callAgentTool(room, 'lifeos_agent_list', {})
    expect('jobs' in list && list.jobs?.every(job => 'status' in job && job.status === 'in_progress') && list.jobs).toHaveLength(5)
  })

  it('locks issued tokens and accepts a new one', async () => {
    const device = 'device-token-for-test'
    await databaseQuery('UPDATE lifeos_sync_rooms SET device_tokens=$2 WHERE room_id=$1', [room, [device]])
    const ping = async (token: string) => (await handleAvenkin(new Request('https://lifeos.test/api/integrations/avenkin/mcp', { method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) }))).status
    const old = await makeAvenkinToken(room, device, false)
    expect(await ping(old)).toBe(200)
    await revokeAvenkinAccess(room)
    expect(await ping(old)).toBe(401)
    await new Promise(resolve => setTimeout(resolve, 5))
    expect(await ping(await makeAvenkinToken(room, device, false))).toBe(200)
  })
})
