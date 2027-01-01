import { CutComparison } from './CutComparison'
import { useState } from 'react'
import { CreativeGLPreview } from './CreativeGLPreview'
import { analyzeCreativeReel, saveCreativeRecipe, type ReelCandidate } from '../../lib/reels'
import { buildCreativeRecipe, CREATIVE_RECIPES } from '../../lib/reels/creative-recipes'

export function CreativeReelPanel({ reel, onUpdated }: { reel: ReelCandidate; onUpdated: (reel: ReelCandidate) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [effectId, setEffectId] = useState<string>('fade')
  const [seconds, setSeconds] = useState(0.35)
  const [evidence, setEvidence] = useState('')
  const [notes, setNotes] = useState('')
  const report = reel.creativeCuts
  const effect = CREATIVE_RECIPES.find(item => item.id === effectId)!
  const active = ['queued','running','retry','budget_paused'].includes(reel.jobStatus || '') ||
    ['UPLOADED','PROCESSING','EXTRACTED','CLASSIFIED','FACT_CHECK_PENDING'].includes(reel.status)
  async function analyze() {
    setBusy(true); setError('')
    try { onUpdated(await analyzeCreativeReel(reel.id)) }
    catch (e) { setError(e instanceof Error ? e.message : 'Analyse fehlgeschlagen.') }
    finally { setBusy(false) }
  }
  async function saveRecipe(){
    setBusy(true);setError('')
    try {onUpdated(await saveCreativeRecipe(reel.id,buildCreativeRecipe(reel.id,effectId,seconds,evidence===''?null:Number(evidence),notes)))}
    catch(e){setError(e instanceof Error?e.message:'Speichern fehlgeschlagen.')}
    finally{setBusy(false)}
  }
  function exportRecipe() {
    try {
      const recipe = buildCreativeRecipe(reel.id, effectId, seconds, evidence === '' ? null : Number(evidence), notes)
      const url = URL.createObjectURL(new Blob([JSON.stringify(recipe,null,2)], {type:'application/json'}))
      const anchor = document.createElement('a')
      anchor.href = url; anchor.download = 'creative-recipe-' + effectId + '.json'
      document.body.appendChild(anchor); anchor.click(); anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) { setError(e instanceof Error ? e.message : 'Export fehlgeschlagen.') }
  }
  return <details>
    <summary>Creative Studio · Schnittanalyse & Rezepte</summary>
    <p className="reel-review-detail__guard">Lokale FFmpeg-Analyse, keine erneute Transkription oder bezahlte KI. Schnittkandidaten sind keine bestätigten Effekte.</p>
    {report?.status === 'done' ? <>
      <div className="reel-review-detail__meta">
        <span>{report.cutsMs.length} Schnittkandidaten</span><span>{report.cutsPerMinute} pro Minute</span><span>{(report.durationMs/1000).toFixed(1)} s</span>
      </div>
      <CutComparison key={reel.id + reel.version} id={reel.id} report={report} />
      <details><summary>Shot-Timeline ({report.shots.length})</summary>
        <div className="reel-transcript">{report.shots.map((shot,i) => <div key={shot.startMs}>{i+1}. {(shot.startMs/1000).toFixed(2)}–{(shot.endMs/1000).toFixed(2)} s</div>)}</div>
      </details>
      {report.coverageLimited && <p>Erkennung begrenzt.</p>}
      {!report.audio && <button type="button" className="secondary-button" disabled={busy || active} onClick={() => void analyze()}>Beat-Analyse ergänzen</button>}
      {report.audio?.status === 'done' && <><h3>Beat Sync</h3><p>{report.audio.bpm === null ? 'Kein stabiler Beat erkannt' : `${report.audio.bpm} BPM (Schätzung)`} · Signalstärke {Math.round(report.audio.confidence*100)}%</p><details><summary>Vorgeschlagene Beat-Cuts</summary><div className="reel-transcript">{(report.beatAlignment || []).filter(c=>c.cutMs!==c.suggestedMs).map(c=><div key={c.cutMs}>{(c.cutMs/1000).toFixed(2)} → {(c.suggestedMs/1000).toFixed(2)} s</div>)}</div></details><p>Nur Vorschläge, keine automatische Änderung am Video.</p></>}
    </> : <>
      {report && <p>{report.status === 'skipped' ? 'Video nicht unterstützt oder zu lang.' : 'Analyse nicht verfügbar.'}</p>}
      <button type="button" className="secondary-button" disabled={busy || active} onClick={() => void analyze()}>{busy ? 'Analysiert …' : 'Schnitte analysieren'}</button>
      {active && <p>Reel-Verarbeitung läuft noch.</p>}
    </>}
    {error && <p role="alert" className="reel-import__error">{error}</p>}
    <CreativeGLPreview />
    <h3>Transition-Rezept</h3>
    <label className="text-field"><span>Effekt</span><select value={effectId} onChange={event => {
      const next = CREATIVE_RECIPES.find(item => item.id === event.target.value)
      if (next) { setEffectId(next.id); setSeconds(next.seconds) }
    }}>{CREATIVE_RECIPES.map(item => <option key={item.id} value={item.id}>{item.family} · {item.label}</option>)}</select></label>
    <p>{effect.technique}</p><p>Sound-Idee: {effect.sound}</p>
    <label className="text-field"><span>Überblendung: {seconds.toFixed(2)} s</span><input type="range" min="0.1" max="2" step="0.05" value={seconds} onChange={event => setSeconds(Number(event.target.value))} /></label>
    {report?.status === 'done' && <label className="text-field"><span>Referenz-Timecode (optional)</span><select value={evidence} onChange={event => setEvidence(event.target.value)}><option value="">Ohne Beleg</option>{report.cutsMs.map(ms => <option key={ms} value={ms}>{(ms/1000).toFixed(2)} s</option>)}</select></label>}
    <label className="text-field"><span>Shot-Plan / Beobachtung</span><textarea rows={3} maxLength={2000} value={notes} onChange={event => setNotes(event.target.value)} /></label>
    <button type="button" className="secondary-button" onClick={exportRecipe}>Rezept als JSON exportieren</button>
    <button type="button" className="primary-button" disabled={busy||active} onClick={()=>void saveRecipe()}>Rezept im Reel speichern</button>
    <details><summary>Gespeicherte Rezepte ({reel.creativeRecipes?.length||0})</summary>
      {(reel.creativeRecipes||[]).map(r=><article key={r.id}><strong>{r.transition} · {r.overlapSeconds.toFixed(2)} s</strong><p>{r.shotPlan}</p><small>Entwurf · Rechte ungeprüft</small></article>)}
    </details>
    <p className="reel-review-detail__guard">Manueller Entwurf; Rechte und Technik noch ungeprüft. Kein automatischer Render oder Knowledge-Publish.</p>
  </details>
}
