import { afterEach, expect, it, vi } from 'vitest'
import { emptyLifeOsState, loadLifeOsState, restoreMemoryCopy } from './store'
import { checkMemoryVersion, compareMemory, exportMemory, readMemory } from './memory'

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

it('recognizes a prior copy while distinguishing changes to the original', () => {
  const copy = { ...note, id: 'copy', updatedAt: '2026-01-01T00:00:00Z', tags: [] }
  expect(compareMemory(note, [copy, note])).toEqual({ existingId: note.id, changed: false })
  expect(compareMemory(note, [copy])).toEqual({ existingId: copy.id, changed: false })
  const changed = { ...note, content: note.content + '!' }
  expect(compareMemory(note, [changed, copy])).toEqual({ existingId: copy.id, changed: true })
  expect(compareMemory(note, [changed])).toEqual({ existingId: undefined, changed: true })
})

it('does not equate notes by title alone or ignore additional fields', () => {
  for (const patch of [{ notes: 'Andere Notiz' }, { tags: ['Test'] }, { confidence: 0 }, { source: 'Test' }]) {
    const other = { ...note, ...patch, id: 'different' }
    expect(compareMemory(note, [other]).existingId).toBeUndefined()
    expect(compareMemory(other, [note]).existingId).toBeUndefined()
  }
})

it('verifies the selected revision separately from content deduplication', async () => {
  const file = await exportMemory(note)
  const candidate = await readMemory(file.text.replaceAll('\n', '\r\n'))
  expect(checkMemoryVersion(candidate, { ...note, tags: [] })).toBe('exact')
  expect(checkMemoryVersion(candidate, { ...note, id: 'same-content' })).toBe('other')
  for (const patch of [{ updatedAt: '2026-01-01T00:00:00Z' }, { createdAt: '2024-01-01T00:00:00Z' },
    { notes: 'changed' }, { content: note.content + '!' }, { tags: ['different'] }]) {
    expect(checkMemoryVersion(candidate, { ...note, ...patch })).toBe('different')
  }
})
