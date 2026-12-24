export const radarKey = 'lifeos.workshop.offers.v1'
export const units = ['g', 'kg', 'ml', 'l', 'Stück', 'Blatt'] as const
export type Offer = {
  id: string
  product: string
  shop: string
  unit: typeof units[number]
  quantity: number
  price: number
  shipping: number
  date: string
}

export function cents(value: string) {
  const clean = value.trim().replace(',', '.')
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(clean)) return NaN
  return Math.round(Number(clean) * 100)
}

export function validOffer(o: Offer) {
  return !!o && [o.id,o.shop,o.product].every(x => typeof x === 'string' && x.trim() && x.length <= 80)
    && units.includes(o.unit) && Number.isFinite(o.quantity) && o.quantity >= 0.001 && o.quantity <= 1000000
    && (!['Stück','Blatt'].includes(o.unit) || Number.isInteger(o.quantity))
    && [o.price,o.shipping].every(n => Number.isSafeInteger(n) && n >= 0 && n < 1e9)
    && o.price > 0 && typeof o.date === 'string' && Number.isFinite(Date.parse(o.date))
}

export function decodeOffers(raw: string | null): Offer[] {
  const rows = JSON.parse(raw ?? '[]')
  if (!Array.isArray(rows) || !rows.every(validOffer) || new Set(rows.map(o => o.id)).size !== rows.length) {
    throw Error('Ungültiger Preisverlauf')
  }
  return rows
}

export function rankOffers(offers: Offer[]) {
  const groups = new Map<string, { key: string, product: string, unit: string, entries: { offer: Offer, rate: number }[] }>()
  for (const offer of offers) {
    const unit = offer.unit === 'g' ? 'kg' : offer.unit === 'ml' ? 'l' : offer.unit
    const key = JSON.stringify([offer.product.trim().toLocaleLowerCase('de-DE'), unit])
    const rate = (offer.price + offer.shipping) * (unit === offer.unit ? 1 : 1000) / offer.quantity / 100
    if (!groups.has(key)) groups.set(key, { key, product: offer.product, unit, entries: [] })
    groups.get(key)!.entries.push({ offer, rate })
  }
  for (const group of groups.values()) group.entries.sort((a,b) => a.rate - b.rate)
  return [...groups.values()]
}

type OfferGroup = ReturnType<typeof rankOffers>[number]

export function demandUnit(group: OfferGroup) {
  return group.unit === 'kg' ? 'g' : group.unit === 'l' ? 'ml' : group.unit
}

function quantityTicks(group: OfferGroup, input: string, allowZero: boolean) {
  const clean = input.trim().replace(',', '.')
  const amount = Number(clean)
  if (!/^\d{1,7}(\.\d{1,3})?$/.test(clean) || (!allowZero && amount === 0) || amount > 1000000 ||
      (['Blatt', 'Stück'].includes(group.unit) && !Number.isInteger(amount))) return null
  return Math.round(amount * 1000)
}

export function netDemand(group: OfferGroup, input: string, stock: string) {
  const demand = quantityTicks(group, input, false)
  const available = quantityTicks(group, stock || '0', true)
  if (demand === null || available === null) return null
  return { missing: Math.max(0, demand - available) / 1000, remaining: Math.max(0, available - demand) / 1000 }
}

// Read a single InvenTree Part snapshot. Never infer availability from gross stock.
export function readPartStock(group: OfferGroup, raw: string) {
  const part = JSON.parse(raw)
  if (!Number.isSafeInteger(part?.pk) || part.pk < 1 || typeof part.name !== 'string' ||
      part.name.trim().toLocaleLowerCase('de-DE') !== group.product.trim().toLocaleLowerCase('de-DE') ||
      part.is_template === true || Number(part.variant_stock ?? 0) !== 0) {
    throw Error('Einzelteil und Produktname prüfen.')
  }
  const unit = demandUnit(group)
  const factor = part.units === unit ? 1 :
    (unit === 'g' && part.units === 'kg') || (unit === 'ml' && part.units === 'l') ? 1000 : 0
  const value = part.unallocated_stock
  if (!factor || !['number', 'string'].includes(typeof value) || !/^\d+(?:\.\d+)?$/.test(String(value))) {
    throw Error('Einheit oder freier Bestand fehlt.')
  }
  const amount = Number(value) * factor
  const rounded = Math.round(amount * 1000) / 1000
  if (Math.abs(rounded - amount) > 1e-9 || quantityTicks(group, String(rounded), true) === null) {
    throw Error('Bestand außerhalb des gültigen Bereichs.')
  }
  return { id: Number(part.pk), amount: rounded }
}

// Compare one offer per order. Integer thousandths avoid rounding up exact multiples.
export function compareOrders(group: OfferGroup, input: string) {
  const required = quantityTicks(group, input, false)
  if (required === null) return null
  const orders = group.entries.map(({ offer }) => {
    const factor = offer.unit === 'kg' || offer.unit === 'l' ? 1000 : 1
    const size = Math.round(offer.quantity * 1000) * factor
    const packs = Math.ceil(required / size)
    const total = packs * offer.price + offer.shipping
    return { offer, packs, total, surplus: (packs * size - required) / 1000 }
  })
  if (orders.some(order => !Number.isSafeInteger(order.total) || order.total > 1e14)) return null
  return orders.sort((a, b) => a.total - b.total || a.surplus - b.surplus)
}

export type MaterialPlan = { input: string, stock: string }
export type MaterialPlans = Record<string, MaterialPlan>

export function purchaseBudget(groups: OfferGroup[], plans: MaterialPlans) {
  const lines = []
  let shipping = 0
  let total = 0
  let covered = 0
  let packs = 0
  for (const group of groups) {
    const plan = plans[group.key]
    if (!plan?.input) continue
    const net = netDemand(group, plan.input, plan.stock)
    if (!net) return null
    if (net.missing === 0) {
      covered++
      continue
    }
    const best = compareOrders(group, String(net.missing))?.[0]
    if (!best) return null
    total += best.total
    shipping += best.offer.shipping
    packs += best.packs
    if (!Number.isSafeInteger(total) || total > 1e14) return null
    lines.push({ key: group.key, ...best })
  }
  return { lines, covered, packs, shipping, total }
}
