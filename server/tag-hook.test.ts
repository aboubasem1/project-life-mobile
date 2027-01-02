import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeTagToken, shakeAction, TAG_ACTIONS, type TagActionId } from '../projectdashboardv1/src/lib/tagLinks.js'
import { summarizeDailyEvent, type DailyEvent } from '../projectdashboardv1/src/lib/dailyEvents.js'
import { normalizeLifeOsState } from '../projectdashboardv1/src/lib/lifeos/store.js'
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
const post = (token: string, method = 'POST', body?: BodyInit) =>
  handleSyncRequest(new Request(`https://example.org/api/tags/${token}`, { method, body }))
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
  for (const { id } of TAG_ACTIONS.filter(item => item.id !== 'inbox' && item.id !== 'share' && item.id !== 'shake')) expect(await scan(id)).toBeTruthy()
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

it('adds the own shake values per scan', async () => {
  expect(shakeAction(40, 850)).toBe('shake-40-850')
  for (const [protein, calories] of [[0, 0], [-1, 100], [301, 0], [0, 5001], [1.5, 100], [NaN, 100]]) expect(shakeAction(protein, calories)).toBeNull()
  expect(await scan('shake-40-850')).toBe('Shake gezählt. Heute: 40 g Protein, 850 kcal')
  later(1)
  expect(await scan('shake-40-850')).toBe('Shake gezählt. Heute: 80 g Protein, 1.700 kcal')
  expect(day()).toMatchObject({ proteinShake: true, proteinGrams: 80, calories: 1700 })
  for (const bad of ['shake', 'shake-0-0', 'shake-9999-1', 'shake-040-850']) {
    expect((await post(await makeTagToken(room.roomId, room.deviceTokens[0], bad as TagActionId))).status).toBe(401)
  }
})

it('puts dictated text into the inbox', async () => {
  const token = await makeTagToken(room.roomId, room.deviceTokens[0], 'inbox')
  const say = (body?: string) => post(token, 'POST', body)
  for (const bad of [undefined, 'kein json', '[]', '{"text":"  "}', '{"text":5}', JSON.stringify({ text: 'x'.repeat(4001) })]) {
    expect((await say(bad)).status).toBe(400)
  }
  expect(room.snapshot).toBeNull()
  const text = JSON.stringify({ text: ' Filter bestellen ' })
  await Promise.all([say(text), say(text)])
  expect(await (await say('{"text":"Zweite Idee"}')).json()).toEqual({ ok: true, message: 'Im Eingang gespeichert' })
  const captures = normalizeLifeOsState(room.snapshot!.lifeOs).captures
  expect(captures.map(item => [item.raw, item.source])).toEqual([['Zweite Idee', 'Kurzbefehl'], ['Filter bestellen', 'Kurzbefehl']])
})

it('checks the whole workout with one scan and adds only what is missing', async () => {
  await scan('squatsDone')
  later(1)
  expect(await scan('workout')).toBe('Workout komplett: erledigt')
  expect(day()).toMatchObject({ pushupsDone: true, squatsDone: true, wallsitDone: true, plankDone: true, coldShower: false })
  later(1)
  expect(await scan('workout')).toBe('Workout komplett: heute schon erledigt')
})

it('keeps a shared link once while it is open in the inbox', async () => {
  const token = await makeTagToken(room.roomId, room.deviceTokens[0], 'share')
  const share = async (text: string) => (await (await post(token, 'POST', JSON.stringify({ text }))).json()).message
  for (const bad of ['', '{"text":" "}', 'GIF89a']) expect((await post(token, 'POST', bad)).status).toBe(400)
  expect(room.snapshot).toBeNull()
  const link = 'https://www.instagram.com/reel/abc/'
  expect(await share(link)).toBe('Im Eingang gespeichert')
  later(1)
  expect(await share(link)).toBe('Liegt schon im Eingang')
  const lifeOs = normalizeLifeOsState(room.snapshot!.lifeOs)
  expect(lifeOs.captures).toMatchObject([{ url: link, source: 'Teilen', status: 'inbox' }])
  expect(lifeOs.captures[0].lifeArea).toBeUndefined()
  lifeOs.captures[0].status = 'archived'
  room.snapshot!.lifeOs = lifeOs
  later(1)
  expect(await share(link)).toBe('Im Eingang gespeichert')
})

it('stores a shared photo as a file and keeps it once', async () => {
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
  const token = await makeTagToken(room.roomId, room.deviceTokens[0], 'share')
  vi.stubEnv('LOCAL_OBJECT_STORAGE_ROOT', '')
  expect((await post(token, 'POST', jpeg)).status).toBe(503)
  expect(room.snapshot).toBeNull()
  const root = await mkdtemp(join(tmpdir(), 'share-'))
  try {
    vi.stubEnv('LOCAL_OBJECT_STORAGE_ROOT', root)
    vi.stubEnv('OBJECT_STORAGE_SIGNING_SECRET', 'test')
    const large = new Uint8Array(6 * 1024 * 1024 + 1)
    large.set(jpeg)
    expect((await post(token, 'POST', large)).status).toBe(413)
    expect(await (await post(token, 'POST', jpeg)).json()).toEqual({ ok: true, message: 'Foto im Eingang gespeichert' })
    later(1)
    expect((await (await post(token, 'POST', jpeg)).json()).message).toBe('Liegt schon im Eingang')
    const { captures } = normalizeLifeOsState(room.snapshot!.lifeOs)
    expect(captures).toHaveLength(1)
    expect(captures[0]).toMatchObject({ raw: 'Foto vom 02.01.2027, 10:00', fileName: 'foto-2027-01-02.jpg',
      fileContentType: 'image/jpeg', fileSize: 7, source: 'Teilen' })
    expect(captures[0].fileDataUrl).toBeUndefined()
    expect((await readdir(root, { recursive: true })).some(name => name.endsWith(captures[0].fileStorageKey!))).toBe(true)
  } finally {
    vi.unstubAllEnvs()
    await rm(root, { recursive: true, force: true })
  }
})
