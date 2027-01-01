import { useState } from 'react'

const scenes = {
  'Atmosphäre': 'Establishing shot, Lichtwechsel, Silhouetten und Reaktionsshot.',
  'Requisiten': 'Nur harmlose, klar gekennzeichnete Requisiten; Detailaufnahme ohne echte Einnahme oder Konsum.',
  'Abstrakte VFX': 'Leere Plate, Maskierung, Licht und Partikel als stilisierte Ebene.',
  'Implizite Handlung': 'Offscreen-Handlung, Perspektivwechsel, Reaktion, Match-Cut.',
} as const
const stages = ['Rechte an Referenz und Musik geprüft', 'Sicherer Drehplan ohne realen Konsum', 'Darsteller und Requisiten freigegeben', 'Schnitt und VFX geprüft', 'Export und Plattformregeln geprüft']
export function RestrictedScenePlanner() {
  const [scene, setScene] = useState<keyof typeof scenes>('Implizite Handlung')
  const [notes, setNotes] = useState('')
  const [checked, setChecked] = useState<number[]>([])
  const [provider, setProvider] = useState('Lokal · FFmpeg / Schnitt')
  const exportPlan = () => {
    const plan = { schemaVersion: 1, title: 'Szenenplan', scene, shotPlan: scenes[scene], notes: notes.trim(), provider, checks: stages.map((label, index) => ({ label, checked: checked.includes(index) })), rightsStatus: checked.includes(0) ? 'operator-checked' : 'unverified', reviewStatus: checked.length === stages.length ? 'reviewed' : 'draft', audioIncluded: false }
    const url = URL.createObjectURL(new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a'); link.href = url; link.download = 'scene-plan.json'; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <section className="card">
    <h3>53 Motion · Szenenplanung</h3>
    <label className="text-field"><span>Inszenierung</span><select value={scene} onChange={event => { setScene(event.target.value as keyof typeof scenes); setChecked([]) }}>{Object.keys(scenes).map(name => <option key={name}>{name}</option>)}</select></label>
    <p>{scenes[scene]}</p>
    <label className="text-field"><span>Shot-Notizen</span><textarea rows={3} maxLength={2000} value={notes} onChange={event => { setNotes(event.target.value); setChecked([]) }} /></label>
    <label className="text-field"><span>Werkzeug für die Vorschau</span><select value={provider} onChange={event => { setProvider(event.target.value); setChecked([]) }}><option>Lokal · FFmpeg / Schnitt</option><option>ComfyUI · genehmigter VFX-Graph</option><option>Externer Videoanbieter · manuelle Prüfung</option></select></label>
    <p className="field-hint">Nur Planung: keine Modellaufrufe, Uploads oder Kosten. Anbieterregeln vor Generierung prüfen; bei Ablehnung eine zulässige Szene wählen.</p>
    <details><summary>Qualitätsprüfung ({checked.length}/{stages.length})</summary>{stages.map((label, index) => <label key={label} className="lifeos-check-row"><input type="checkbox" checked={checked.includes(index)} onChange={event => setChecked(current => event.target.checked ? [...current, index] : current.filter(value => value !== index))} /><span>{label}</span></label>)}</details>
    <button className="primary-button" type="button" onClick={exportPlan}>Szenenplan exportieren</button>
  </section>
}
