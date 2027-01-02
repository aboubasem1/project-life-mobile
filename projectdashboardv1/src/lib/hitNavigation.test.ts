import { describe, expect, it } from 'vitest'
import { moveHitSelection } from './hitNavigation'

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
