import { afterEach, expect, it, vi } from 'vitest'
import { emptyLifeOsState, loadLifeOsState, restoreMemoryCopy } from './store'
import { exportMemory, readMemory } from './memory'

afterEach(() => vi.unstubAllGlobals())

const date = '2025-01-01T00:00:00.000Z'
const note = {
  id: 'synthetic', title: 'Test', notes: 'Nur Testdaten', type: 'thought' as const,
  summary: '', content: 'ü'.repeat(5100), topics: [], tags: [], source: '', createdAt: date, updatedAt: date,
}

it('restores a complete new copy in one write and preserves the existing record', async () => {
  let raw = JSON.stringify({ ...emptyLifeOsState(), knowledge: [note], extra: 42 })
  const setItem = vi.fn((_key: string, value: string) => { raw = value })
  vi.stubGlobal('localStorage', { getItem: () => raw, setItem })
  const id = restoreMemoryCopy(await readMemory((await exportMemory(note)).text))
  expect(id).toBeTruthy()
  expect(id).not.toBe(note.id)
  expect(setItem).toHaveBeenCalledTimes(1)
  expect(JSON.parse(raw).extra).toBe(42)
  expect(JSON.parse(raw).knowledge[1]).toEqual(note)
  const state = loadLifeOsState()
  expect(state.knowledge[0]).toMatchObject({ id, content: note.content, notes: note.notes })
  expect(state.events[0]).toMatchObject({ entityId: id, type: 'knowledge.created', payload: {} })
})

it('keeps damaged, incompatible or concurrently modified storage untouched', () => {
  const setItem = vi.fn()
  const valid = JSON.stringify(emptyLifeOsState())
  for (const raw of ['{', 'null', '{}', JSON.stringify({ ...emptyLifeOsState(), version: -1 }), valid]) {
    const getItem = vi.fn().mockReturnValueOnce(raw).mockReturnValue('changed')
    vi.stubGlobal('localStorage', { getItem, setItem })
    expect(restoreMemoryCopy(note)).toBeNull()
  }
  expect(setItem).not.toHaveBeenCalled()
})

it('reports failed reads and quota errors without retrying a partial write', () => {
  const fail = () => { throw new Error('Storage unavailable') }
  const setItem = vi.fn(fail)
  vi.stubGlobal('localStorage', { getItem: fail, setItem })
  expect(restoreMemoryCopy(note)).toBeNull()
  expect(setItem).not.toHaveBeenCalled()
  vi.stubGlobal('localStorage', { getItem: () => null, setItem })
  expect(restoreMemoryCopy(note)).toBeNull()
  expect(setItem).toHaveBeenCalledTimes(1)
})
