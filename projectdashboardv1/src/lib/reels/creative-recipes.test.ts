import { describe, expect, it } from 'vitest'
import { buildCreativeRecipe, CREATIVE_RECIPES } from './creative-recipes'
describe('creative recipes', () => {
  it('exports fourteen unique allowed recipes', () => {
    expect(new Set(CREATIVE_RECIPES.map(r => r.id)).size).toBe(14)
    expect(CREATIVE_RECIPES.every(r => r.seconds >= .1 && r.seconds <= 2)).toBe(true)
  })
  it('marks manually selected techniques as unverified drafts', () => {
    expect(buildCreativeRecipe('reel','fade',.3,1200,' shot ')).toMatchObject({
      referenceId:'reel', evidenceTimecodesMs:[1200], reviewStatus:'draft', confidence:null, rightsStatus:'unverified', shotPlan:'shot', audioIncluded:false
    })
  })
  it('rejects invalid parameters', () => {
    expect(() => buildCreativeRecipe('reel','unknown',.3,null,'')).toThrow()
    expect(() => buildCreativeRecipe('reel','fade',NaN,null,'')).toThrow()
    expect(() => buildCreativeRecipe('reel','fade',.3,-1,'')).toThrow()
  })
})
