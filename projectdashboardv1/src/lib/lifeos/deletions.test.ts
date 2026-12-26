import { describe, expect, it } from 'vitest'
import { mergeLifeOsSnapshots } from '../../../../server/lifeos-merge'
import { applyPublishedKnowledge } from '../reels/publish'
import { deleteLifeOsItem, mergeDeletions, reviveBackup } from './deletions'
import { emptyLifeOsState, mergeLifeOsState, normalizeKnowledge, normalizeLifeOsState } from './store'

const old = '2026-12-01T00:00:00.000Z'
const now = '2026-12-26T00:00:00.000Z'
const later = '2026-12-27T00:00:00.000Z'
const note = normalizeKnowledge({ id: 'k', title: 'Notiz', createdAt: old, updatedAt: old })!
const full = { ...emptyLifeOsState(), knowledge: [note] }
const gone = deleteLifeOsItem(full, 'knowledge', 'k', now)

describe('deletions', () => {
  it('wins against older copies in both merge directions, on device and server', () => {
    expect(gone.deleted).toEqual({ 'knowledge:k': now })
    for (const merge of [mergeLifeOsState, mergeLifeOsSnapshots] as Array<(a: unknown, b: unknown) => unknown>) {
      for (const merged of [merge(full, gone), merge(gone, full)]) expect(merged).toMatchObject({ knowledge: [], deleted: { 'knowledge:k': now } })
    }
  })
  it('keeps the deletion when an app without this feature uploads', () => {
    const legacy: Record<string, unknown> = { ...full }
    delete legacy.deleted
    const merged = mergeLifeOsSnapshots(gone, legacy)
    expect(merged).toMatchObject({ knowledge: [], deleted: { 'knowledge:k': now } })
  })
  it('keeps an entry that was edited after the deletion', () => {
    const edited = { ...full, knowledge: [{ ...note, title: 'Neu', updatedAt: later }] }
    expect(mergeLifeOsState(gone, edited).knowledge).toHaveLength(1)
    expect(mergeLifeOsSnapshots(gone, edited)).toMatchObject({ knowledge: [{ title: 'Neu' }] })
  })
  it('also deletes an entry whose clock runs ahead, and reel knowledge', () => {
    const reel = { ...note, sourceReelId: 'r', updatedAt: later }
    const state = { ...full, knowledge: [reel] }
    expect(mergeLifeOsState(state, deleteLifeOsItem(state, 'knowledge', 'k', now)).knowledge).toEqual([])
    expect(mergeLifeOsSnapshots(state, deleteLifeOsItem(state, 'knowledge', 'k', now))).toMatchObject({ knowledge: [] })
  })
  it('lets the owner bring an entry back from a backup or by publishing the reel again', () => {
    const restored = mergeLifeOsState(gone, reviveBackup(full, gone.deleted))
    expect(restored.knowledge.map(item => item.id)).toEqual(['k'])
    expect(mergeLifeOsState(gone, restored).knowledge).toHaveLength(1)
    const draft = { id: 'k', reelId: 'r', title: 'Reel', content: '', summary: '', source: '', topics: [], tags: [], evidenceLabel: 'unverified', createdAt: old, updatedAt: old }
    const published = applyPublishedKnowledge(gone, [draft] as unknown as Parameters<typeof applyPublishedKnowledge>[1]).state
    expect(normalizeLifeOsState(published).knowledge).toHaveLength(1)
  })
  it('ignores damaged records and leaves other entries alone', () => {
    expect(mergeDeletions({ 'knowledge:a': 'x', 'runs:b': now, 'knowledge:c': now }, null, [now], { 'knowledge:c': old })).toEqual({ 'knowledge:c': now })
    expect(deleteLifeOsItem(full, 'knowledge', 'other', now)).toBe(full)
    expect(normalizeLifeOsState({ ...full, deleted: 'x' }).knowledge).toHaveLength(1)
  })
})
