import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { makeTagToken, TAG_ACTIONS, type TagActionId } from '../projectdashboardv1/src/lib/tagLinks.js'
import { summarizeDailyEvent, type DailyEvent } from '../projectdashboardv1/src/lib/dailyEvents.js'
import { mergeIncomingSnapshot } from './sync-core.js'
import { handleSyncRequest } from './sync-router.js'
import type { SyncRoom, SyncSnapshot } from './sync-store.js'

let room: SyncRoom
vi.mock('./sync-store.js', async original => ({
  ...await original<typeof import('./sync-store.js')>(),
  getRoom: async (id: string) => id === room.roomId ? structuredClone(room) : null,
  saveRoom: async (next: SyncRoom) => { room = structuredClone(next) },
}))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-02T09:00:00.000Z') })
  room = { roomId: randomUUID(), deviceTokens: [randomUUID(), randomUUID()], snapshot: null,
    pairCode: null, pairCodeExpiresAt: null, createdAt: '', updatedAt: '' }
})
afterEach(() => { vi.useRealTimers() })

const later = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000)
const post = (token: string, method = 'POST') =>
  handleSyncRequest(new Request(`https://example.org/api/tags/${token}`, { method }))
async function scan(action: TagActionId) {
  const response = await post(await makeTagToken(room.roomId, room.deviceTokens[1], action))
  expect(response.status).toBe(200)
  return (await response.json()).message as string
}
const day = () => room.snapshot!.entries[0] as Record<string, unknown>
const log = () => room.snapshot!.dailyEvents as DailyEvent[]

it('runs only the signed action and never on GET', async () => {
  const [, key] = room.deviceTokens
  const token = await makeTagToken(room.roomId, key, 'coldShower')
  for (const bad of [key, token.replace('coldShower', 'water-500'), token.slice(0, -1) + (token.endsWith('0') ? '1' : '0'),
    await makeTagToken(room.roomId, randomUUID(), 'coldShower'), await makeTagToken(randomUUID(), key, 'coldShower'),
    await makeTagToken(room.roomId, key, 'journalText' as TagActionId)]) {
    expect((await post(bad)).status).toBe(401)
  }
  expect((await post(token, 'GET')).status).toBe(405)
  expect(room.snapshot).toBeNull()
})

it('supports every offered action', async () => {
  for (const { id } of TAG_ACTIONS) expect(await scan(id)).toBeTruthy()
})

it('checks a routine once', async () => {
  expect(await scan('coldShower')).toBe('Cold Shower: erledigt')
  const revision = room.snapshot!.revision
  later(1)
  expect(await scan('coldShower')).toBe('Cold Shower: heute schon erledigt')
  expect(day().coldShower).toBe(true)
  expect(room.snapshot!.revision).toBe(revision)
})

it('adds water per scan and ignores an accidental double scan', async () => {
  await Promise.all([scan('water-250'), scan('water-250')])
  expect(day().waterLiters).toBe(0.25)
  later(1)
  expect(await scan('water-500')).toBe('Wasser heute: 0,75 l')
})

it('starts and ends focus with the same tag', async () => {
  await scan('water-250')
  const entry = structuredClone(day())
  expect(await scan('focus')).toMatch(/Fokus läuft/)
  expect(day()).toEqual(entry)
  later(45)
  expect(await scan('focus')).toBe('Fokus beendet: 45 Min.')
  expect(day()).toMatchObject({ deepWorkHours: 0.75, focusDone: true, waterLiters: 0.25 })
  expect(log().map(summarizeDailyEvent)).toContain('Fokus per Tag: 45 Min.')
  later(5)
  expect(await scan('focus')).toMatch(/Fokus läuft/)
  later(30)
  await scan('focus')
  expect(day().deepWorkHours).toBe(1.25)
})

it('drops a forgotten focus block', async () => {
  await scan('focus')
  later(241)
  expect(await scan('focus')).toMatch(/Fokus läuft/)
  expect(room.snapshot!.entries).toEqual([])
})

it('survives a later push from a phone that has not seen the scan', async () => {
  const phone: SyncSnapshot = { revision: 1, updatedAt: '2027-01-02T08:00:00.000Z', dailyEvents: [],
    entries: [{ date: '2027-01-02', mood: 'gut', waterLiters: 0, updatedAt: '2027-01-02T12:00:00.000Z' }] }
  await scan('water-500')
  await scan('focus')
  const merged = mergeIncomingSnapshot(room.snapshot, phone).snapshot
  expect(merged.entries[0]).toMatchObject({ mood: 'gut', waterLiters: 0.5 })
  room.snapshot = merged
  later(60)
  expect(await scan('focus')).toBe('Fokus beendet: 60 Min.')
})
