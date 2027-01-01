import { pins, guides, totals, website, link, type Result } from './traffic.ts'

type Campaign = {
  approved: Record<number,boolean>
  offers: Record<number,string>
  results: Record<number,Result>
  url: string
}

function download(name:string, data:Blob|string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(typeof data === 'string' ? new Blob([data],{type:name.endsWith('html')?'text/html':'text/csv'}) : data)
  a.download = name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}

function draw(canvas:HTMLCanvasElement,pin:typeof pins[number]) {
  const c = canvas.getContext('2d')!
  const colors = ['#b2dcfd','#fcd6ac','#aadaca','#e2d4ff','#fac8be','#d5e6a8']
  c.fillStyle = colors[pin.variant]
  c.fillRect(0,0,1000,1500)
  c.fillStyle = '#122e40'
  c.font = 'bold 34px sans-serif'
  c.fillText('DESK NOTES     /     '+String(pin.id).padStart(2,'0'),72,114)
  c.font = '84px Georgia'
  c.fillText(pin.topic,72,280,850)
  c.font = 'bold 66px sans-serif'
  c.fillText(pin.hook,72,404,850)
  c.fillRect(70,520,860,3)
  c.font = '44px sans-serif'
  let line = '', y = 650
  for (const word of pin.description.split(' ')) {
    if (c.measureText(line+word).width > 834) {
      c.fillText(line,72,y)
      line = ''
      y += 62
    }
    line += word+' '
  }
  c.fillText(line,72,y)
  c.beginPath()
  c.roundRect(70,1270,860,140,70)
  c.fill()
  c.fillStyle = 'white'
  c.fillText('Open the six-step checklist  →',154,1355,700)
}

export function openTraffic(projectId:string) {
  const key = 'lifeos.traffic.v1.'+projectId
  let state:Campaign
  try {
    state = JSON.parse(localStorage.getItem(key) || 'null') ?? {approved:{},offers:{},results:{},url:''}
  } catch {
    alert('Lokale Kampagne konnte nicht gelesen werden.')
    return
  }
  const host = document.createElement('div')
  const root = host.attachShadow({mode:'open'})
  root.innerHTML = `<style>
  *{box-sizing:border-box}dialog{border:none;border-radius:26px;width:min(94vw,560px);max-width:96vw;max-height:90dvh;padding:20px;background:light-dark(#f5f9fe,#152334);color:light-dark(#15314d,#edf6ff);color-scheme:light dark;font:16px/1.45 system-ui;overflow:auto}
  dialog::backdrop{background:#102e4c66}header{display:flex;align-items:center;justify-content:space-between}h2{font-size:23px;margin:6px 0}small{font-size:14px}button,input,select{font:inherit;color:inherit;background:transparent;border:1px solid #879fb5;border-radius:13px;width:100%;min-height:44px;padding:8px;margin:4px 0}button,summary{cursor:pointer}header button{width:44px}
  #approve{background:#185fa6;color:white;border:0;font-weight:600}summary{padding:14px 0;min-height:48px;font-weight:600}details{border-top:1px solid #899eb34a;margin-top:8px}canvas{width: min(60%,196px);display:block;margin:14px auto;border-radius:14px}p{margin:8px 0}label{display:block;margin-top:8px}output{display:block;font-weight:600}button:disabled{opacity:.55}
  </style><dialog aria-label="Traffic und Monetarisierung">
  <header><small>DESK NOTES · 30 TAGE</small><button aria-label="Schließen">×</button></header>
  <h2>Traffic & Monetarisierung</h2><small id="progress"></small>
  <label>Pin auswählen<select></select></label>
  <canvas width="1000" height="1500" role="img"></canvas>
  <button id="approve"></button><button id="png">PNG speichern</button>
  <details><summary>Ratgeber und Produktlink</summary><p id="copy" lang="en"></p>
  <form id="product"><label>Affiliate-Link für diesen Ratgeber<input type="url" name="offer" placeholder="https://"></label><button>Link übernehmen</button></form></details>
  <details><summary>Website und Redaktionsplan</summary>
  <p>Alle 15 Ratgeber inklusive hinterlegter Produktlinks. Vor Veröffentlichung prüfen.</p>
  <button id="site">Website als HTML speichern</button>
  <form id="plan"><label>Adresse der veröffentlichten Website<input type="url" name="base" required placeholder="https://"></label>
  <button id="csv">Freigegebene Pins als CSV</button></form></details>
  <details><summary>Ergebnisse auswerten</summary><p id="report"></p>
  <form id="metrics">Gesamtwerte für den gewählten Pin
  <label>Impressionen<input name="views" type="number" min="0" required></label>
  <label>Ausgehende Klicks<input name="clicks" type="number" min="0" required></label>
  <label>Verkäufe<input name="sales" type="number" min="0" required></label>
  <label>Provision in Euro<input name="euros" type="number" min="0" step="0.01" required></label>
  <button>Werte übernehmen</button></form></details>
  <output role="status"></output><small>Nur auf diesem Gerät. Keine automatische Veröffentlichung.</small></dialog>`
  document.body.append(host)
  const dialog = root.querySelector('dialog')!
  const el = (id:string)=>root.getElementById(id)!
  const field = (name:string)=>root.querySelector<HTMLInputElement>('input[name="'+name+'"]')!
  const status = root.querySelector('output')!
  const select = root.querySelector('select')!
  const canvas = root.querySelector('canvas')!
  const current = ()=>pins[select.selectedIndex]
  const approved = ()=>pins.filter(p=>state.approved[p.id])
  const keys = ['views','clicks','sales','euros'] as const
  root.querySelector<HTMLButtonElement>('header button')!.onclick = ()=>dialog.close()
  dialog.onclose = ()=>host.remove()
  pins.forEach(p=>select.add(new Option('Tag '+p.day+' · '+p.id+' · '+p.hook,String(p.id))))
  select.selectedIndex = Math.max(0,pins.findIndex(p=>!state.approved[p.id]))
  field('base').value = state.url
  function render() {
    const p = current()
    el('progress').textContent = approved().length+' von 90 Pins freigegeben'
    el('approve').textContent = state.approved[p.id] ? 'Freigabe zurücknehmen' : 'Pin freigeben'
    ;(el('csv') as HTMLButtonElement).disabled = !approved().length
    draw(canvas,p)
    canvas.setAttribute('aria-label',[p.topic,p.hook,p.description].join('. '))
    el('copy').textContent = guides[p.guide].slice(0,3).join(' · ')
    field('offer').value = state.offers[p.guide] || ''
    for (const k of keys) field(k).value = String(state.results[p.id]?.[k] ?? '')
    report()
  }
  function report() {
    const rows = Object.values(state.results)
    const t = totals(rows)
    el('report').textContent = rows.length ? `${rows.length} Pins · ${t.views} Impressionen · ${t.clicks} Klicks · CTR ${t.ctr === null?'–':t.ctr.toFixed(2)+' %'} · ${t.sales} Verkäufe · ${t.euros.toFixed(2)} €` : 'Noch keine Messwerte.'
  }
  function save(next:Campaign) {
    try {
      localStorage.setItem(key,JSON.stringify(next))
      state = next
      status.textContent = 'Lokal gespeichert.'
      return true
    } catch {
      status.textContent = 'Speichern fehlgeschlagen.'
      return false
    }
  }
  select.onchange = ()=>{status.textContent='';render()}
  el('approve').onclick = ()=>{
    const id = current().id
    if(save({...state,approved:{...state.approved,[id]:!state.approved[id]}})) {
      el('progress').textContent = approved().length+' von 90 Pins freigegeben'
      el('approve').textContent = state.approved[id] ? 'Freigabe zurücknehmen' : 'Pin freigeben'
      ;(el('csv') as HTMLButtonElement).disabled = !approved().length
    }
  }
  el('png').onclick = ()=>{
    const name = 'desk-'+current().id+'.png'
    canvas.toBlob(blob=>{if(blob) download(name,blob)})
  }
  el('product').onsubmit = e=>{
    e.preventDefault()
    const value = field('offer').value.trim()
    if(value && !link(value)) {status.textContent='Bitte einen gültigen HTTPS-Link verwenden.';return}
    save({...state,offers:{...state.offers,[current().guide]:link(value)}})
  }
  el('metrics').onsubmit = e=>{
    e.preventDefault()
    const row = Object.fromEntries(keys.map(k=>[k,field(k).valueAsNumber])) as Result
    if(save({...state,results:{...state.results,[current().id]:row}})) report()
  }
  el('site').onclick = ()=>download('index.html',website(state.offers))
  el('plan').onsubmit = e=>{
    e.preventDefault()
    const url = link(field('base').value)
    if(!url) {status.textContent='Bitte eine gültige HTTPS-Adresse verwenden.';return}
    if(!save({...state,url})) return
    const rows = approved().map(p=>{
      const dest = new URL(url)
      dest.searchParams.set('utm_source','pinterest')
      dest.searchParams.set('utm_content','desk-'+p.id)
      dest.hash = 'guide-'+(p.guide+1)
      return [p.day,'desk-'+p.id+'.png',p.topic+' • '+p.hook,p.description,dest.href]
    })
    download('desk.csv',[['Day','File','Title','Description','URL'],...rows].map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n'))
  }
  render()
  dialog.showModal()
}
