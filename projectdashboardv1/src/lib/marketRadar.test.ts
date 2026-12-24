import { expect, test } from 'vitest'
import { purchaseBudget, netDemand, readPartStock, compareOrders, demandUnit, cents, decodeOffers, rankOffers, validOffer, type Offer } from './marketRadar'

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

test('small order reverses unit ranking and shipping applies once per order', () => {
  const [group] = rankOffers([sample, { ...sample, id:'2', shop:'B', quantity:1, unit:'kg', price:2699, shipping:0 }])
  expect(demandUnit(group)).toBe('g')
  expect(compareOrders(group, '450')?.[0]).toMatchObject({ packs:1, total:1600, surplus:50 })
  expect(compareOrders(group, '1000')?.map(o => o.total)).toEqual([2699,2800])
  expect(compareOrders(group, '1500')?.[0]).toMatchObject({ packs:3, total:4000, surplus:0 })
})
test('uses exact thousandths and separates units', () => {
  const [group] = rankOffers([{ ...sample, quantity:0.1, unit:'l' }])
  expect(demandUnit(group)).toBe('ml')
  expect(compareOrders(group, '300')?.[0].packs).toBe(3)
  expect(compareOrders(group, '300,001')?.[0].packs).toBe(4)
  const [paper] = rankOffers([{ ...sample, quantity:25, unit:'Blatt' }])
  expect(compareOrders(paper, '60')?.[0]).toMatchObject({ packs:3, surplus:15 })
  for (const bad of ['0','1,5','1e2','-4','','1000001']) expect(compareOrders(paper,bad)).toBeNull()
})
test('resolves equal totals using the lower surplus without changing stored prices', () => {
  const [group] = rankOffers([{...sample, quantity:750}, {...sample, id:'2'}])
  expect(compareOrders(group, '450')?.[0].offer.id).toBe('2')
  expect(group.entries[0].offer.quantity).toBe(750)
  expect(compareOrders(rankOffers([{...sample, quantity:0.001, price:999999999}])[0], '1000000')).toBeNull()
})

test('subtracts available stock in thousandths and avoids orders for covered demand', () => {
  const [group] = rankOffers([sample])
  expect(netDemand(group,'0,3','0,1')).toEqual({ missing:0.2, remaining:0 })
  expect(netDemand(group,'1000','1200')).toEqual({ missing:0, remaining:200 })
  expect(netDemand(group,'1000','1000')?.missing).toBe(0)
  expect(netDemand(group,'1000','-1')).toBeNull()
  expect(netDemand(group,'1000','')?.missing).toBe(1000)
})

test('imports only compatible unallocated InvenTree stock, excluding variants', () => {
  const [group] = rankOffers([sample])
  const part = { pk:4, name:'Resin', units:'kg', unallocated_stock:'0.500', in_stock:10 }
  expect(readPartStock(group, JSON.stringify(part))).toEqual({ id:4, amount:500 })
  for (const change of [{name:'Other'}, {units:'ml'}, {variant_stock:1}, {is_template:true},
    {unallocated_stock:null}, {unallocated_stock:undefined}, {unallocated_stock:-1}, {unallocated_stock:0.0000005}]) {
    expect(() => readPartStock(group, JSON.stringify({...part, ...change}))).toThrow()
  }
  const [paper] = rankOffers([{...sample,unit:'Blatt'}])
  expect(netDemand(paper, '10', '1.5')).toBeNull()
})

test('budgets separate orders including shipping and deducts stock before ranking', () => {
  const groups = rankOffers([sample, { ...sample, id:'2', shop:'B', unit:'kg', quantity:1, price:2699, shipping:0 },
    { ...sample, id:'3', product:'Papier', quantity:25, unit:'Blatt', price:500, shipping:200 }])
  const plans = {
    [groups[0].key]: { input:'1000', stock:'500' },
    [groups[1].key]: { input:'60', stock:'10' },
  }
  expect(purchaseBudget(groups, plans)).toMatchObject({total:2800, shipping:600, packs:3, covered:0})
  plans[groups[0].key].stock = '1000'
  expect(purchaseBudget(groups, plans)).toMatchObject({total:1200, shipping:200, packs:2, covered:1})
  plans[groups[0].key].input = '0'
  expect(purchaseBudget(groups, plans)).toBeNull()
  plans[groups[0].key].input = ''
  expect(purchaseBudget(groups, plans)?.total).toBe(1200)
})

test('normalizes product keys and separates incompatible units', () => {
  const groups = rankOffers([sample, { ...sample, id:'2', unit:'ml' }])
  expect(groups[0].key).toBe(rankOffers([{ ...sample, product:' RESIN ' }])[0].key)
  const plan = { [groups[0].key]: { input:'500', stock:'500' } }
  expect(purchaseBudget(groups, plan)).toEqual({lines:[], covered:1, packs:0, shipping:0, total:0})
  expect(purchaseBudget(groups.slice(1), plan)?.covered).toBe(0)
})
