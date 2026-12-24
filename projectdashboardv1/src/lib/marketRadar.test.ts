import { expect, test } from 'vitest'
import { cents, decodeOffers, rankOffers, validOffer, type Offer } from './marketRadar'

const sample: Offer = { id:'1', product:'Resin', shop:'A', quantity:500, unit:'g', price:1200, shipping:400, date:'2026-12-24' }

test('shipping can reverse the order for different package sizes', () => {
  const [group] = rankOffers([sample, { ...sample, id:'2', product:'resin', quantity:1, unit:'kg', price:2700, shipping:0 }])
  expect(group.entries.map(e => e.rate)).toEqual([27,32])
})
test('keeps mass, volume, sheets and pieces separate', () => {
  const groups = rankOffers([sample, {...sample, unit:'ml'}, {...sample, unit:'l'}, {...sample, unit:'Blatt'}, {...sample, unit:'Stück'}])
  expect(groups.map(g => g.unit)).toEqual(['kg','l','Blatt','Stück'])
  expect(groups[1].entries[1].rate).toBe(32)
})
test('rejects invalid quantities, ambiguous money and malformed storage', () => {
  expect(cents('19,95')).toBe(1995)
  for (const bad of ['-2','1.200,50','1e2','']) expect(cents(bad)).toBeNaN()
  expect(validOffer({...sample, quantity:0})).toBe(false)
  expect(validOffer({...sample, quantity:0.5, unit:'Blatt'})).toBe(false)
  for (const raw of ['{}','[null]',JSON.stringify([sample,sample])]) expect(() => decodeOffers(raw)).toThrow()
  expect(decodeOffers(JSON.stringify([sample]))).toEqual([sample])
})
