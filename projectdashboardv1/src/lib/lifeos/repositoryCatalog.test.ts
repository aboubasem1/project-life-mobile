import { afterEach, expect, it, vi } from 'vitest'
import { addCatalogEntries, catalogEntries, CATALOG_TAG, catalogSourceUrl } from './repositoryCatalog'
import { emptyLifeOsState, importRepositoryCatalog } from './store'
import { documentsFromLifeOs, searchLibrary } from './knowledgeRank'
afterEach(() => vi.unstubAllGlobals())
const now = '2026-12-26T20:00:00.000Z'

it('seeds unique, searchable and safely scoped entries, including existing skills', () => {
  const first = addCatalogEntries(emptyLifeOsState(), now)
  expect(first.added).toBe(28)
  expect(new Set(first.state.knowledge.map(item => item.id)).size).toBe(28)
  expect(first.state.knowledge.every(item => item.tags.includes(CATALOG_TAG) && item.lifeArea === 'work')).toBe(true)
  expect(first.state.knowledge.every(item => item.sourceUrl?.startsWith('https://github.com/'))).toBe(true)
  expect(searchLibrary(documentsFromLifeOs(first.state), '#' + CATALOG_TAG)).toHaveLength(28)
  expect(searchLibrary(documentsFromLifeOs(first.state), 'Impeccable')[0]?.title).toBe('Impeccable')
  expect(first.state.events).toHaveLength(28)
  expect(addCatalogEntries(first.state, now).state).toBe(first.state)
})
it('never replaces an edited item, pre-existing URL, or deleted item', () => {
  const state = emptyLifeOsState()
  const [first, second, third] = catalogEntries
  state.knowledge = [{ ...first, title: 'Edited', createdAt: now, updatedAt: now }, { ...second, id: 'owner-note', sourceUrl: second.sourceUrl?.toUpperCase() + '/', createdAt: now, updatedAt: now }]
  state.deleted['knowledge:' + third.id] = now
  const result = addCatalogEntries(state, now)
  expect(result.added).toBe(25)
  expect(result.state.knowledge).toContain(state.knowledge[0])
  expect(result.state.knowledge).toContain(state.knowledge[1])
  expect(result.state.knowledge.some(item => item.id === third.id)).toBe(false)
})
it('uses one write, preserves other state, rejects bad storage, and reports write failures', () => {
  let raw = JSON.stringify({ ...emptyLifeOsState(), extra: 42 })
  const setItem = vi.fn((_key: string, value: string) => { raw = value })
  vi.stubGlobal('localStorage', { getItem: () => raw, setItem })
  expect(importRepositoryCatalog()).toBe(28)
  expect(importRepositoryCatalog()).toBe(0)
  expect(setItem).toHaveBeenCalledTimes(1)
  expect(JSON.parse(raw).extra).toBe(42)
  raw = '{'
  expect(importRepositoryCatalog()).toBeNull()
  expect(setItem).toHaveBeenCalledTimes(1)
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw Error('quota') } })
  expect(importRepositoryCatalog()).toBeNull()
})

it('only exposes allowlisted source links with the catalog tag', () => {
  const item = catalogEntries[0]
  expect(catalogSourceUrl(item)).toBe(item.sourceUrl)
  expect(catalogSourceUrl({ ...item, sourceUrl: 'javascript:alert(1)' })).toBeUndefined()
  expect(catalogSourceUrl({ ...item, tags: [] })).toBeUndefined()
})
