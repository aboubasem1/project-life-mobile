import { useEffect, useRef, useState } from 'react'
import { fetchCutPreview } from '../../lib/reels/api'
import { profiles, planCuts, type Profile, type Report } from '../../lib/reels/cut-profiles'
import './cut-comparison.css'

export function CutComparison({ id, report }: { id: string; report: Report }) {
  const [urls, setUrls] = useState<Record<string,string>>({})
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const controller = useRef<AbortController | null>(null)
  const resources = useRef<string[]>([])
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => () => {
    controller.current?.abort()
    resources.current.splice(0).forEach(url => URL.revokeObjectURL(url))
  }, [])

  async function render(list: readonly Profile[]) {
    if (controller.current) return
    const job = new AbortController()
    controller.current = job
    setError('')
    try {
      for (const p of list) {
        if (urls[p.id]) continue
        setBusy(p.name)
        const blob = await fetchCutPreview(id, p.id, job.signal)
        if (job.signal.aborted) break
        const url = URL.createObjectURL(blob)
        resources.current.push(url)
        setUrls(prev => ({ ...prev, [p.id]: url }))
      }
    } catch (e) {
      if (!job.signal.aborted) setError(e instanceof Error ? e.message : 'Bitte erneut versuchen.')
    } finally {
      controller.current = null
      setBusy('')
    }
  }

  if (!(report.durationMs >= 500 && report.durationMs <= 180000)) return <p>Vorschau für 0,5 bis 180 Sekunden verfügbar.</p>
  const count = Object.keys(urls).length
  return <details onToggle={e => {
    if (!e.currentTarget.open) container.current?.querySelectorAll('video').forEach(v => v.pause())
  }}>
    <summary>Schnittvarianten vergleichen · {count}/5</summary>
    <p>Bis zu 12 Sekunden pro Vorschau. Das Original bleibt erhalten.</p>
    {busy ? <button type="button" className="secondary-button" onClick={() => controller.current?.abort()}>Abbrechen</button>
      : count < profiles.length && <button type="button" className="primary-button" onClick={() => void render(profiles)}>
        {count ? 'Übrige Varianten erstellen' : 'Alle fünf erstellen'}
      </button>}
    <p role="status">{busy ? busy + ' wird erstellt …' : count ? count + ' von 5 bereit' : ''}</p>
    {error && <p role="alert">{error}</p>}
    <div className="cut-comparison" ref={container}>
      {profiles.map(p => {
        const clips = planCuts(report, p)
        const audio = p.id === 'music' || p.id === 'educational'
        const beat = report.audio?.status === 'done' && report.audio.bpm && report.audio.beatsMs.length
        return <article key={p.id}>
          <strong>{p.name}</strong>
          <div className="cut-strip" aria-hidden="true">{clips.map(c =>
            <i key={c.start} style={{ flex: c.end - c.start }} />)}</div>
          <span>{p.hint}{p.id === 'music' && (beat ? ' · Beat-Raster' : ' · gleichmäßiges Ersatzraster')}{!audio && ' · stumm'}</span>
          {urls[p.id] ? <>
            <video aria-label={p.name} controls playsInline preload="metadata" src={urls[p.id]} onPlay={e => {
              container.current?.querySelectorAll('video').forEach(v => { if (v !== e.currentTarget) v.pause() })
            }} />
            <a href={urls[p.id]} download={p.id + '.mp4'}>MP4 speichern</a>
          </> : <button type="button" className="secondary-button" disabled={!!busy}
            onClick={() => void render([p])}>{p.name} erstellen</button>}
        </article>
      })}
    </div>
  </details>
}
