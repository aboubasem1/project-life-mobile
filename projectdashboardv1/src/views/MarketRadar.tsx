import { useState, type FormEvent } from 'react'
import { cents, decodeOffers, radarKey, rankOffers, units, validOffer, type Offer } from '../lib/marketRadar'

const money = new Intl.NumberFormat('de-DE', { style:'currency', currency:'EUR', maximumFractionDigits:4 })
const field = { width:'100%', minWidth:0, minHeight:44, fontSize:16, boxSizing:'border-box' as const }
const grid = { display:'grid', gap:10, gridTemplateColumns:'minmax(0,1fr)' }

function read() {
  const raw = localStorage.getItem(radarKey)
  return { raw, offers:decodeOffers(raw) }
}

export function MarketRadar() {
  const [state, setState] = useState(() => { try { return read() } catch { return null } })
  const [notice, setNotice] = useState('')
  const [remove, setRemove] = useState('')
  function save(offers: Offer[]) {
    try {
      if (!state || localStorage.getItem(radarKey) !== state.raw) {
        setNotice('Preisverlauf geändert. Bitte Werkstatt neu öffnen.')
        return false
      }
      const raw = JSON.stringify(offers)
      localStorage.setItem(radarKey, raw)
      setState({ raw, offers })
      setRemove('')
      return true
    } catch {
      setNotice('Speichern fehlgeschlagen. Bitte Browserspeicher prüfen.')
      return false
    }
  }
  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!state) return
    const form = event.currentTarget
    const data = new FormData(form)
    const value = (key: string) => String(data.get(key) ?? '').trim()
    const quantity = value('quantity').replace(',', '.')
    const offer: Offer = {
      id:crypto.randomUUID(), product:value('product'), shop:value('shop'),
      unit:value('unit') as Offer['unit'], quantity:Number(quantity),
      price:cents(value('price')), shipping:cents(value('shipping')), date:new Date().toISOString(),
    }
    if (!/^\d+(\.\d{1,3})?$/.test(quantity) || !validOffer(offer)) {
      setNotice('Produkt und Anbieter prüfen. Menge und Preis müssen positiv sein. Beträge ohne Tausenderpunkt eingeben.')
      return
    }
    if (save([offer, ...state.offers])) {
      form.reset()
      setNotice('Angebot auf diesem Gerät gespeichert.')
    }
  }
  return <details style={{ minWidth:0, overflowWrap:'anywhere' }}>
    <summary style={{ cursor:'pointer', minHeight:44 }}><strong>Marktradar · Einkauf</strong></summary>
    {!state ? <p role="alert">Preisverlauf nicht lesbar. Gespeicherte Daten bleiben erhalten.</p> :
      <div style={grid}>
        <p>Gleiche Produktnamen werden inklusive Versand verglichen. Manuelle Preise bleiben in diesem Browser.</p>
        <form onSubmit={add} style={grid}>
          <label>Produkt<input required style={field} name="product" maxLength={80} placeholder="Resin Grau" /></label>
          <label>Anbieter<input required style={field} name="shop" maxLength={80} /></label>
          <div style={{ ...grid, gridTemplateColumns:'repeat(2,minmax(0,1fr))' }}>
            <label>Menge<input required style={field} name="quantity" inputMode="decimal" /></label>
            <label>Einheit<select style={field} name="unit">{units.map(u => <option key={u}>{u}</option>)}</select></label>
          </div>
          <label>Packungspreis (€)<input required style={field} name="price" inputMode="decimal" /></label>
          <label>Versand (€)<input required style={field} name="shipping" defaultValue="0" inputMode="decimal" /></label>
          <button type="submit" className="primary-button">Angebot speichern</button>
        </form>
        <span role="status">{notice}</span>
        {rankOffers(state.offers).map(group => <section key={JSON.stringify([group.product,group.unit])} style={grid}>
          <strong>{group.product} · pro {group.unit}</strong>
          {group.entries.map(({offer,rate}) => <div key={offer.id} style={{ borderTop:'1px solid var(--border, #8885)', paddingTop:8 }}>
            <strong>{offer.shop} · {money.format(rate)}/{group.unit}</strong>
            <p>{offer.quantity.toLocaleString('de-DE')} {offer.unit} · {money.format((offer.price+offer.shipping)/100)} inkl. Versand · {new Date(offer.date).toLocaleDateString('de-DE')}</p>
            {remove === offer.id ? <div style={grid}>
              <button type="button" className="secondary-button" onClick={() => {
                if (save(state.offers.filter(o => o.id !== offer.id))) setNotice('Angebot entfernt.')
              }}>Entfernen bestätigen</button>
              <button type="button" className="text-button" onClick={() => setRemove('')}>Abbrechen</button>
            </div> : <button type="button" style={{ minHeight:44 }} className="text-button" onClick={() => setRemove(offer.id)}>Angebot entfernen</button>}
          </div>)}
        </section>)}
      </div>}
  </details>
}
