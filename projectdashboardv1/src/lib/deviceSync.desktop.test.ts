import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mergeIncomingSnapshot } from '../../../server/sync-core'
import type { SyncSnapshot } from '../../../server/sync-store'
import { acceptProposal } from './agents'
import { pullDeviceSync, pushDeviceSync, saveSyncCredentials } from './deviceSync'
import { deleteLifeOsItem, loadLifeOsState, patchLifeOsState, saveLifeOsState } from './lifeos'

const entry = { date: '2026-12-26', waterLiters: 2, updatedAt: '2026-12-26T10:00:00.000Z' }
const proposal = { id: 'p1', agent: 'Claude', title: 'Lieferant', content: 'Liefert dienstags', source: '', createdAt: '2026-12-26T10:00:00.000Z' }
let server: SyncSnapshot
let pushes: SyncSnapshot[]
const serverKnowledge = () => ((server.lifeOs as { knowledge?: Array<{ id: string; lifeArea?: string }> }).knowledge ?? [])

function device(width: number) {
  const data = new Map<string, string>()
  const storage = {
    getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value) },
    removeItem: (key: string) => { data.delete(key) }, clear: () => data.clear(), key: () => null, length: 0,
  }
  vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('window', { innerWidth: width, localStorage: storage, dispatchEvent: () => true, CustomEvent, addEventListener: () => {}, setTimeout, clearTimeout, location: { origin: 'https://life.test' } })
  vi.stubGlobal('navigator', { onLine: true })
  vi.stubGlobal('StorageEvent', class extends Event {})
  saveSyncCredentials({ roomId: 'room', deviceToken: 'token', pairedAt: '2026-12-26T00:00:00.000Z' } as Parameters<typeof saveSyncCredentials>[0])
}

beforeEach(() => {
  pushes = []
  server = { revision: 5, updatedAt: '2026-12-26T10:00:00.000Z', entries: [entry], settings: { theme: 'phone' }, lifeOs: { version: 1, knowledge: [] } }
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (String(url).includes('/api/sync/push')) {
      const incoming = JSON.parse(String(init?.body)).snapshot as SyncSnapshot
      pushes.push(incoming)
      server = mergeIncomingSnapshot(server, incoming).snapshot
      return Response.json({ revision: server.revision, updatedAt: server.updatedAt })
    }
    if (String(url).includes('/api/sync/pull')) return Response.json({ snapshot: server })
    return Response.json({ ok: true, agents: [], proposals: [] })
  })
})
afterEach(() => vi.unstubAllGlobals())

describe('sync from a desktop', () => {
  it('uploads knowledge confirmed on a desktop without touching the phone tracking', async () => {
    device(1280)
    await acceptProposal(proposal, 'work')
    await pushDeviceSync()
    expect(serverKnowledge()).toMatchObject([{ id: 'proposal-p1', lifeArea: 'work' }])
    expect(pushes[0].entries).toEqual([])
    expect(Object.keys(pushes[0]).sort()).toEqual(['entries', 'lifeOs', 'revision', 'updatedAt'])
    expect(server.entries).toMatchObject([entry])
    expect(server.settings).toEqual({ theme: 'phone' })
  })

  it('catches up knowledge that was confirmed earlier and then stays quiet', async () => {
    device(1280)
    await acceptProposal(proposal, 'work')
    await pullDeviceSync()
    expect(serverKnowledge().map(item => item.id)).toEqual(['proposal-p1'])
    await pullDeviceSync()
    const settled = { count: pushes.length, revision: server.revision }
    for (let i = 0; i < 3; i += 1) await pullDeviceSync()
    expect({ count: pushes.length, revision: server.revision }).toEqual(settled)
  })

  it('keeps a newer phone edit when the desktop copy is older', async () => {
    device(1280)
    await acceptProposal(proposal, 'work')
    const old = loadLifeOsState().knowledge[0]
    server.lifeOs = { version: 1, knowledge: [{ ...old, lifeArea: 'growth', updatedAt: '2099-01-01T00:00:00.000Z' }] }
    await pushDeviceSync()
    expect(serverKnowledge()).toMatchObject([{ lifeArea: 'growth' }])
  })

  it('deletes knowledge on every device, also when another one still has it', async () => {
    device(1280)
    await acceptProposal(proposal, 'work')
    await pullDeviceSync()
    const phoneCopy = loadLifeOsState()
    expect(serverKnowledge()).toHaveLength(1)
    patchLifeOsState(current => deleteLifeOsItem(current, 'knowledge', 'proposal-p1'))
    await pushDeviceSync()
    await pullDeviceSync()
    expect(loadLifeOsState().knowledge).toEqual([])
    expect(serverKnowledge()).toEqual([])

    device(390)
    saveLifeOsState(phoneCopy)
    await pushDeviceSync()
    expect(serverKnowledge()).toEqual([])
    await pullDeviceSync()
    expect(loadLifeOsState().knowledge).toEqual([])
    await pullDeviceSync()
    const settled = pushes.length
    for (let i = 0; i < 3; i += 1) await pullDeviceSync()
    expect(pushes).toHaveLength(settled)
  })

  it('still uploads everything from a phone', async () => {
    device(390)
    await acceptProposal(proposal, 'work')
    await pushDeviceSync()
    expect(serverKnowledge()).toHaveLength(1)
    expect(pushes[0]).toHaveProperty('dailyEvents')
  })
})
