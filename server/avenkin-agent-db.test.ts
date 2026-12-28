import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const url = process.env.JO_TEST_DATABASE_URL
if (url) process.env.DATABASE_URL = url

import { closeDatabase, databaseQuery, ensureDatabaseSchema } from './database.ts'
import { callAgentTool } from './avenkin-agent.ts'

// Real SQL: the reservation, the unique key and the daily limit must also hold for parallel calls.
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

  it('sends parallel repeats once and stops at five jobs', async () => {
    const repeats = await Promise.all([1, 2, 3].map(() => submit('Same brief')))
    expect(new Set(repeats.map(job => 'job_id' in job && job.job_id)).size).toBe(1)
    expect(runs).toHaveLength(1)
    const more = await Promise.all([1, 2, 3, 4, 5, 6].map(n => submit('Brief ' + n)))
    expect(more.filter(job => 'job_id' in job)).toHaveLength(4)
    expect(runs).toHaveLength(5)
    const list = await callAgentTool(room, 'lifeos_agent_list', {})
    expect('jobs' in list && list.jobs?.every(job => 'status' in job && job.status === 'in_progress') && list.jobs).toHaveLength(5)
  })
})
