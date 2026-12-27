import { it, vi } from 'vitest'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { makeAvenkinToken } from '../projectdashboardv1/src/lib/avenkin.js'
import { handleAvenkin } from './avenkin.js'
import type { SyncRoom } from './sync-store.js'
import { inboxCaptures, normalizeLifeOsState } from '../projectdashboardv1/src/lib/lifeos/store.js'

vi.mock('./sync-store.js', () => ({
  getRoom: async (id: string) => id === room.roomId ? room : null,
  saveRoom: async () => {},
}))
vi.mock('./sync-core.js', () => ({ SyncHttpError: Error }))

vi.mock('./avenkin-agent.js', () => ({
  ...(() => {
    const agentTools = [{ name: 'lifeos_agent_submit', inputSchema: { properties: { target: {}, brief: {}, confirmed: {} } } }]
    return { agentTools, agentToolsFor: () => agentTools }
  })(),
  callAgentTool: async () => ({ dispatch_state: 'submitted' }),
}))

const room: SyncRoom = {
  roomId: randomUUID(), deviceTokens: [randomUUID()], snapshot: null,
  pairCode: null, pairCodeExpiresAt: null, createdAt: '', updatedAt: '',
}
function send(token: string, method: string, params = {}, id: number | null = 1, origin?: string) {
  return handleAvenkin(new Request('https://example.org/api/integrations/avenkin/mcp', {
    method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', ...(origin ? { origin } : {}) },
    body: JSON.stringify({ jsonrpc: '2.0', id: id ?? undefined, method, params }),
  }))
}

it('limits access by room, scope, origin and expiry', async () => {
  const key = room.deviceTokens[0]
  const token = await makeAvenkinToken(room.roomId, key, false)
  for (const bad of ['', key, token.replace('capture', 'agenda'), await makeAvenkinToken(room.roomId, key, true, Date.now() - 1), await makeAvenkinToken(room.roomId, randomUUID(), false)]) {
    assert.equal((await send(bad, 'ping')).status, 401)
  }
  assert.equal((await send(token, 'ping', {}, 1, 'https://other.example')).status, 403)
  assert.equal((await (await send(token, 'initialize', { protocolVersion: '2025-06-18' })).json()).result.protocolVersion, '2025-06-18')
  const handshake = await send(token, 'initialize', { protocolVersion: '2024-11-05' }, 0)
  assert.equal((await handshake.json()).result.protocolVersion, '2024-11-05')
  assert.equal((await send(token, 'notifications/initialized', {}, null)).status, 202)
  assert.equal((await (await send(token, 'tools/list')).json()).result.tools.length, 3)
  for (const params of [
    { name: 'lifeos_agenda' },
    { name: 'lifeos_task', arguments: { day: '2026-02-30', title: 'X' } },
    { name: 'lifeos_note', arguments: { text: 'X', roomId: 'other' } },
    { name: 'lifeos_note', arguments: { text: ' ' } },
  ]) assert.equal((await (await send(token, 'tools/call', params)).json()).error.code, -32602)
})

it('stores notes and tasks, deduplicates retries and reads only open titles', async () => {
  const token = await makeAvenkinToken(room.roomId, room.deviceTokens[0], true)
  const task = { name: 'lifeos_task', arguments: { title: 'CoolPod testen', day: 'tomorrow' } }
  await send(token, 'tools/call', task, null)
  assert.equal(room.snapshot, null)
  await Promise.all([send(token, 'tools/call', task), send(token, 'tools/call', task),
    send(token, 'tools/call', { name: 'lifeos_note', arguments: { text: 'Private Idee' } })])
  const snapshot = (room as SyncRoom).snapshot
  assert.equal(snapshot?.revision, 2)
  assert.match(JSON.stringify(snapshot?.quickNote), /Private Idee/)
  const entries = snapshot?.entries as { date: string, anchors: string[], anchorsDone: boolean[] }[]
  const tomorrow = new Date(Date.parse(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })) + 86400000).toISOString().slice(0, 10)
  const entry = entries.find(e => e.date === tomorrow)!
  entry.anchors.push('Erledigt')
  entry.anchorsDone.push(true)
  const response = await send(token, 'tools/call', { name: 'lifeos_agenda', arguments: { day: 'tomorrow' } })
  assert.deepEqual(JSON.parse((await response.json()).result.content[0].text), { date: tomorrow, total: 1, tasks: ['CoolPod testen'] })
})

it('requires a separately signed agent scope and preserves optional agenda permission', async () => {
  const ordinary = await makeAvenkinToken(room.roomId, room.deviceTokens[0], true)
  const agent = await makeAvenkinToken(room.roomId, room.deviceTokens[0], false, undefined, true)
  const combined = await makeAvenkinToken(room.roomId, room.deviceTokens[0], true, undefined, true)
  const names = async (token: string) => (await (await send(token, 'tools/list')).json()).result.tools.map((tool: {name: string}) => tool.name)
  assert.equal((await names(ordinary)).includes('lifeos_agent_submit'), false)
  assert.equal((await names(agent)).includes('lifeos_agent_submit'), true)
  assert.equal((await names(agent)).includes('lifeos_agenda'), false)
  assert.equal((await names(combined)).includes('lifeos_agenda'), true)
  const params = { name: 'lifeos_agent_submit', arguments: { target: 'opencode', brief: 'Test', confirmed: true } }
  assert.equal((await (await send(ordinary, 'tools/call', params)).json()).error.code, -32602)
  assert.equal((await send(ordinary.replace('.agenda.', '.agent-agenda.'), 'ping')).status, 401)
  assert.equal(JSON.parse((await (await send(agent, 'tools/call', params)).json()).result.content[0].text).dispatch_state, 'submitted')
})

it('puts notes into the inbox and keeps everything else', async () => {
  const token = await makeAvenkinToken(room.roomId, room.deviceTokens[0], false)
  const before = structuredClone((room as SyncRoom).snapshot)
  const save = { name: 'lifeos_inbox', arguments: { text: 'Brillentest' } }
  const answers = await Promise.all([send(token, 'tools/call', save), send(token, 'tools/call', save)])
  assert.equal((await answers[0].json()).result.content[0].text, 'Im Eingang gespeichert')
  await send(token, 'tools/call', { name: 'lifeos_inbox', arguments: { text: 'Zweite Idee' } })
  const after = (room as SyncRoom).snapshot
  const captures = inboxCaptures(normalizeLifeOsState(after?.lifeOs))
  assert.deepEqual(captures.map(item => item.title).sort(), ['Brillentest', 'Zweite Idee'])
  assert.equal(captures[0].source, 'Avenkin')
  assert.equal(captures[0].lifeArea, undefined)
  assert.deepEqual(after?.entries, before?.entries)
  assert.deepEqual(after?.quickNote, before?.quickNote)
  assert.equal(after?.revision, (before?.revision ?? 0) + 2)
})

it('requires a separate signed permission for both gates', async () => {
  const ordinary = await makeAvenkinToken(room.roomId, room.deviceTokens[0], true, undefined, true)
  const enabled = await makeAvenkinToken(room.roomId, room.deviceTokens[0], true, undefined, true, true)
  const call = (token: string, args: object) => send(token, 'tools/call', { name: 'lifeos_gate', arguments: args })
  assert.ok((await (await call(ordinary, { gate: 'morning' })).json()).error)
  assert.equal((await call(ordinary.replace('.agent-agenda.', '.gates-agent-agenda.'), { gate: 'evening' })).status, 401)
  const list = await (await send(enabled, 'tools/list')).json()
  assert.ok(list.result.tools.some((tool: { name: string }) => tool.name === 'lifeos_gate'))
  room.snapshot = { revision: 1, updatedAt: '', entries: [] }
  const status = JSON.parse((await (await call(enabled, { gate: 'evening' })).json()).result.content[0].text)
  assert.ok(status.cursor)
  await call(enabled, { gate: 'evening', cursor: status.cursor, answer: 'okay' })
  assert.equal(room.snapshot.revision, 2)
  await call(enabled, { gate: 'evening', cursor: status.cursor, answer: 'okay' })
  assert.equal(room.snapshot.revision, 2)
})

it('appends a spoken task without inheriting a stale completion flag and rejects invalid days', async () => {
  const token = await makeAvenkinToken(room.roomId, room.deviceTokens[0], true)
  const date = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })
  room.snapshot = { revision: 1, updatedAt: '', entries: [{ date, anchors: ['Alt'], anchorsDone: [true, true] }] }
  const add = (day: string) => send(token, 'tools/call', { name: 'lifeos_task', arguments: { title: 'Neuer Punkt', day } })
  assert.ok((await (await add('2027-02-29')).json()).error)
  await Promise.all([add('heute'), add('today')])
  const response = await send(token, 'tools/call', { name: 'lifeos_agenda', arguments: { day: 'Heute' } })
  assert.deepEqual(JSON.parse((await response.json()).result.content[0].text).tasks, ['Neuer Punkt'])
  assert.equal(room.snapshot.revision, 2)
})
