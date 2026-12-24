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
  const groups = new Map<string, { product: string, unit: string, entries: { offer: Offer, rate: number }[] }>()
  for (const offer of offers) {
    const unit = offer.unit === 'g' ? 'kg' : offer.unit === 'ml' ? 'l' : offer.unit
    const key = JSON.stringify([offer.product.trim().toLocaleLowerCase('de-DE'), unit])
    const rate = (offer.price + offer.shipping) * (unit === offer.unit ? 1 : 1000) / offer.quantity / 100
    if (!groups.has(key)) groups.set(key, { product: offer.product, unit, entries: [] })
    groups.get(key)!.entries.push({ offer, rate })
  }
  for (const group of groups.values()) group.entries.sort((a,b) => a.rate - b.rate)
  return [...groups.values()]
}
