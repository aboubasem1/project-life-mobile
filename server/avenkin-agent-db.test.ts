import { createServer, type Server } from 'node:http'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const url = process.env.JO_TEST_DATABASE_URL
if (url) process.env.DATABASE_URL = url

import { closeDatabase, databaseQuery, ensureDatabaseSchema } from './database.ts'
import { callAgentTool } from './avenkin-agent.ts'

// Real SQL: the reservation, the unique key and the daily limit must also hold for parallel calls.
describe.skipIf(!url)('agent jobs in Postgres', () => {
  const room = randomUUID()
  const issues: string[] = []
  let server: Server
  const submit = (brief: string) => callAgentTool(room, 'lifeos_agent_submit', { target: 'opencode', brief, confirmed: true })

  beforeAll(async () => {
    server = createServer((request, response) => {
      response.setHeader('content-type', 'application/json')
      if (request.url?.endsWith('/agents')) return response.end(JSON.stringify([{ id: 'coder', status: 'idle' }]))
      issues.push(randomUUID())
      request.resume().on('end', () => response.end(JSON.stringify({ id: issues.at(-1) })))
    })
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
    const address = server.address() as { port: number }
    const real = globalThis.fetch
    vi.stubGlobal('fetch', (input: string, init?: RequestInit) => real(input.replace('http://paperclip:3100', `http://127.0.0.1:${address.port}`), init))
    for (const [key, value] of Object.entries({ AVENKIN_AGENT_ROOM_ID: room, AVENKIN_PAPERCLIP_URL: 'http://paperclip:3100', AVENKIN_PAPERCLIP_TOKEN: 'test', AVENKIN_PAPERCLIP_COMPANY_ID: 'company', AVENKIN_OPENCODE_AGENT_ID: 'coder' })) vi.stubEnv(key, value)
    await ensureDatabaseSchema()
    await databaseQuery('INSERT INTO lifeos_sync_rooms(room_id, created_at, updated_at) VALUES($1, now(), now())', [room])
  })
  afterAll(async () => {
    await databaseQuery('DELETE FROM lifeos_sync_rooms WHERE room_id=$1', [room])
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    server.close()
    await closeDatabase()
  })

  it('sends parallel repeats once and stops at five jobs', async () => {
    const repeats = await Promise.all([1, 2, 3].map(() => submit('Same brief')))
    expect(new Set(repeats.map(job => 'job_id' in job && job.job_id)).size).toBe(1)
    expect(issues).toHaveLength(1)
    const more = await Promise.all([1, 2, 3, 4, 5, 6].map(n => submit('Brief ' + n)))
    expect(more.filter(job => 'job_id' in job)).toHaveLength(4)
    expect(issues).toHaveLength(5)
    const list = await callAgentTool(room, 'lifeos_agent_list', {})
    expect('jobs' in list && list.jobs.every(job => job.dispatch_state === 'submitted') && list.jobs).toHaveLength(5)
  })
})
