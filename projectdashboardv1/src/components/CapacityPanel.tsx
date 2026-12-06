import { AlertCircle, Timer } from 'lucide-react'
import type { CapacityAssessment } from '../lib/timeCapacity'

export function CapacityPanel({ result, onSettings }: { result: CapacityAssessment; onSettings: () => void }) {
  const { status, plannedOverMinutes, queueOverMinutes, conflicts, beyondMidnight } = result
  const color = status === 'conflict' ? 'var(--danger)' : status === 'warning' ? 'var(--warning)' : 'var(--text-muted)'
  return (
    <section className="card" style={{ padding: 14, marginBottom: 10 }} aria-label="Zeitkapazität">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <strong style={{ display: 'flex', alignItems: 'center', gap: 8, color }}>
          {status === 'ok' ? <Timer size={17} /> : <AlertCircle size={17} />}
          {status === 'conflict' ? 'Zeitkonflikt im Tagesplan' : status === 'warning' ? 'Kapazität wird knapp' : 'Zeitkapazität'}
        </strong>
        <button type="button" className="small-button" onClick={onSettings}>Anpassen</button>
      </div>
      <p style={{ margin: '8px 0', fontSize: 13 }}>
        {result.plannedMinutes} Min. fest geplant · {result.remainingMinutes} Min. verfügbar
        {result.queueMinutes > 0 && <> · {result.queueMinutes} Min. offene Fokusliste</>}
      </p>
      <div className="mini-progress" aria-hidden="true">
        <span style={{ width: Math.min(100, result.utilization) + '%', background: color }} />
      </div>
      <div role="status" aria-live="polite">
        {plannedOverMinutes > 0 && <p style={{ color }}>Dir fehlen {plannedOverMinutes} Min. für fest geplante Aufgaben.</p>}
        {queueOverMinutes > plannedOverMinutes && <p style={{ color }}>Wenn du die gesamte offene Fokusliste heute erledigen willst, fehlen {queueOverMinutes} Min.</p>}
        {conflicts.length > 0 && <p style={{ color }}>{conflicts[0].first} und {conflicts[0].second} überschneiden sich um {conflicts[0].minutes} Min.{conflicts.length > 1 ? ' Weitere Konflikte: ' + (conflicts.length - 1) + '.' : ''}</p>}
        {beyondMidnight.length > 0 && <p style={{ color }}>Über Mitternacht geplant: {beyondMidnight.join(', ')}.</p>}
      </div>
      <details style={{ marginTop: 8 }}>
        <summary style={{ cursor: 'pointer', fontSize: 12 }}>Details zur Schätzung</summary>
        <p className="field-hint">20 % Puffer · {result.completedMinutes} Min. bereits verbraucht · {result.estimatedCount} offene Aufgaben automatisch geschätzt. Nicht terminierte Fokusaufgaben sind eine Vorschau, keine festen Termine. Nicht erfasste Termine werden nicht berücksichtigt.</p>
        {conflicts.slice(1).map((conflict, index) => <p key={index}>{conflict.first} / {conflict.second}: {conflict.minutes} Min.</p>)}
        {status !== 'ok' && <p className="field-hint">Verschiebe weniger wichtige Aufgaben oder passe ihre Dauer an. LifeOS ändert nichts ohne dich.</p>}
      </details>
    </section>
  )
}
