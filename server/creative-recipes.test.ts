import {describe,it,expect} from 'vitest'
import {normalizeCreativeRecipe} from './creative-recipes.js'
describe('creative recipe storage',()=>{
 it('ignores client-supplied identity and approval',()=>expect(normalizeCreativeRecipe({transition:'fade',overlapSeconds:.4,referenceId:'other',reviewStatus:'reviewed',rightsStatus:'cleared'},'owned','id')).toMatchObject({referenceId:'owned',reviewStatus:'draft',rightsStatus:'unverified'}))
 it('rejects invalid filters and timecodes',()=>{expect(()=>normalizeCreativeRecipe({transition:'shell',overlapSeconds:.4},'r','i')).toThrow();expect(()=>normalizeCreativeRecipe({transition:'fade',overlapSeconds:.4,evidenceTimecodesMs:[-1]},'r','i')).toThrow()})
})
