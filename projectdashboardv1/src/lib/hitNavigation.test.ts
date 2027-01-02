import { describe, expect, it } from 'vitest'
import { moveHitSelection, topHits } from './hitNavigation'

describe('topHits', () => {
  it('shows the project before its tasks', () => {
    const tasks = Array.from({ length: 7 }, (_, index) => ({ id: `t${index}`, kind: 'task' as const, title: `Schritt ${index}`, snippet: 'CoolPod' }))
    const found = topHits([...tasks, { id: 'p', kind: 'project', title: 'CoolPod', snippet: 'Projekt' }], ' coolpod ', 6)
    expect(found.map(hit => hit.id)).toEqual(['p', 't0', 't1', 't2', 't3', 't4'])
  })
})

describe('moveHitSelection', () => {
  it('returns nothing for an empty list', () => {
    expect(moveHitSelection(null, 0, 1)).toBeNull()
    expect(moveHitSelection(1, 0, 1)).toBeNull()
  })

  it('selects the first item when moving down from nothing', () => {
    expect(moveHitSelection(null, 3, 1)).toBe(0)
  })

  it('selects the last item when moving up from nothing', () => {
    expect(moveHitSelection(null, 3, -1)).toBe(2)
  })

  it('moves down and clamps at the end', () => {
    expect(moveHitSelection(0, 3, 1)).toBe(1)
    expect(moveHitSelection(2, 3, 1)).toBe(2)
  })

  it('moves up and clamps at the start', () => {
    expect(moveHitSelection(2, 3, -1)).toBe(1)
    expect(moveHitSelection(0, 3, -1)).toBe(0)
  })
})
