import { useState, type FormEvent } from 'react'
import { purchaseBudget, type MaterialPlans, type MaterialPlan, readPartStock, netDemand, compareOrders, demandUnit, cents, decodeOffers, radarKey, rankOffers, units, validOffer, type Offer } from '../lib/marketRadar'

const money = new Intl.NumberFormat('de-DE', { style:'currency', currency:'EUR', maximumFractionDigits:4 })
const field = { width:'100%', minWidth:0, minHeight:44, fontSize:16, boxSizing:'border-box' as const }
const grid = { display:'grid', gap:10, gridTemplateColumns:'minmax(0,1fr)' }

function read() {
  const raw = localStorage.getItem(radarKey)
  return { raw, offers:decodeOffers(raw) }
}

function OrderComparison({ group, plan, update }: {
  group: ReturnType<typeof rankOffers>[number]
  plan?: MaterialPlan
  update: (patch: Partial<MaterialPlan>) => void
}) {
  const { input = '', stock = '' } = plan ?? {}
  const setInput = (value: string) => update({ input: value })
  const setStock = (value: string) => update({ stock: value })
  const unit = demandUnit(group)
  const [preview, setPreview] = useState<ReturnType<typeof readPartStock> | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const net = netDemand(group, input, stock)
  const orders = net?.missing ? compareOrders(group, String(net.missing)) : null
  async function importPart(file: File) {
    setBusy(true)
    setError('')
    setPreview(null)
    try {
      if (file.size > 512 * 1024) throw Error()
      setPreview(readPartStock(group, new TextDecoder('utf-8', { fatal:true }).decode(await file.arrayBuffer())))
    } catch {
      setError('Bitte InvenTree-Einzelteil als JSON prüfen. Name und Einheit müssen passen, freier Bestand muss angegeben sein. Maximal 512 KB.')
    } finally { setBusy(false) }
  }
  const whole = unit === 'Stück' || unit === 'Blatt'
  return <div style={grid}>
    <label>Bedarf ({unit})
      <input style={field} inputMode={whole ? 'numeric' : 'decimal'} placeholder="Menge eingeben"
        value={input} onChange={event => setInput(event.target.value)} />
    </label>
    <label>Freier Bestand ({unit})
      <input style={field} inputMode={whole ? 'numeric' : 'decimal'} placeholder="0" value={stock}
        onChange={event => { setStock(event.target.value); setPreview(null); setError('') }} />
    </label>
    <details>
      <summary style={{ minHeight:44, cursor:'pointer' }}>InvenTree-Bestand einlesen</summary>
      <p>Einzelteil als JSON auswählen. Nur für diese Berechnung, ohne Synchronisierung. Aktualität vor Übernahme prüfen.</p>
      <input type="file" accept=".json" aria-label="InvenTree-Datei" disabled={busy} style={field}
        onChange={event => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file) void importPart(file)
        }} />
      {error && <p role="alert">{error}</p>}
      {preview && <div style={grid}>
        <p>Teil #{preview.id} · {group.product} · {preview.amount.toLocaleString('de-DE')} {unit} frei</p>
        <button type="button" className="secondary-button" onClick={() => {
          setStock(String(preview.amount).replace('.', ','))
          setPreview(null)
        }}>Bestand übernehmen</button>
      </div>}
    </details>
    {input && net?.missing === 0 && <p role="status">Bedarf gedeckt · {net.remaining.toLocaleString('de-DE')} {unit} übrig · kein Einkauf nötig</p>}
    {input && net?.missing !== 0 && !orders && <p role="alert">Bitte eine positive {whole ? 'ganze Zahl' : 'Menge mit bis zu drei Nachkommastellen'} bis 1.000.000 eingeben. Bei sehr hohen Kosten die Menge reduzieren.</p>}
    {orders && <div aria-live="polite" style={grid}>
      <p>Fehlmenge · {net?.missing.toLocaleString('de-DE')} {unit}</p>
      <p>Gesamtpreis je Angebot · ganze Packungen, Versand einmalig</p>
      <ol style={{ ...grid, margin:0, paddingInlineStart:24 }}>
        {orders.map(({ offer, packs, total, surplus }) => <li key={offer.id}>
          <b>{offer.shop} · {money.format(total / 100)}</b>
          <div>{packs.toLocaleString('de-DE')} × {offer.quantity.toLocaleString('de-DE')} {offer.unit} · {surplus.toLocaleString('de-DE')} {unit} übrig</div>
        </li>)}
      </ol>
    </div>}
    {input && <button type="button" className="secondary-button" onClick={() => setInput('')}>Bedarf zurücksetzen</button>}
  </div>
}

export function MarketRadar() {
  const [state, setState] = useState(() => { try { return read() } catch { return null } })
  const [notice, setNotice] = useState('')
  const [remove, setRemove] = useState('')
  const [plans, setPlans] = useState<MaterialPlans>({})
  const groups = rankOffers(state?.offers ?? [])
  const budget = purchaseBudget(groups, plans)
  function save(offers: Offer[]) {
    try {
      if (!state || localStorage.getItem(radarKey) !== state.raw) {
        setNotice('Preisverlauf geändert. Bitte Werkstatt neu öffnen.')
        return false
      }
      const raw = JSON.stringify(offers)
      localStorage.setItem(radarKey, raw)
      setState({ raw, offers })
      const active = new Set(rankOffers(offers).map(group => group.key))
      setPlans(current => Object.fromEntries(Object.entries(current).filter(([key]) => active.has(key))))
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
        {!budget ? <p role="status">Einkaufsbudget offen · Bitte Bedarf und Bestand prüfen.</p> :
          budget.lines.length + budget.covered > 0 && <aside aria-label="Einkaufsbudget" style={grid}>
            <strong>Geplanter Einkauf · {money.format(budget.total / 100)}</strong>
            <span>{budget.packs} Packungen · davon Versand {money.format(budget.shipping / 100)}</span>
            <span>Aus Bestand gedeckte Positionen · {budget.covered}</span>
            {budget.lines.map(({ key, offer, packs, total }) =>
              <div key={key}>{offer.product} · {offer.shop} · {packs} × {offer.quantity.toLocaleString('de-DE')} {offer.unit} · {money.format(total / 100)}</div>)}
            <small>Nur Positionen mit Bedarf. Je Material das günstigste erfasste Angebot, Versand separat je Position. Gilt bis zum Schließen der Werkstatt.</small>
          </aside>}
        {groups.map(group => <section key={group.key} style={grid}>
          <strong>{group.product}</strong>
          <OrderComparison group={group} plan={plans[group.key]} update={patch =>
            setPlans(current => ({ ...current, [group.key]: { ...(current[group.key] ?? { input:'', stock:'' }), ...patch } }))
          } />
          <span>Preis pro {group.unit} bei einer Packung</span>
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
