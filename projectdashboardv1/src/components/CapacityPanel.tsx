import { AlertCircle, Timer } from 'lucide-react'
import type { CapacityAssessment, CapacityMove, suggestCapacityMoves } from '../lib/timeCapacity'

const moveDate = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' })

export function CapacityPanel({ result, onSettings, onMove }: {
  result: CapacityAssessment & ReturnType<typeof suggestCapacityMoves>
  onSettings: () => void
  onMove: (move: CapacityMove) => void
}) {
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
      {result.moves.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <strong>Verschiebevorschläge</strong>
          <ul style={{ paddingInlineStart: 18, overflowWrap: 'anywhere' }}>
            {result.moves.map(move => {
              const day = moveDate.format(new Date(move.date + 'T00:00:00Z'))
              return <li key={move.source + ':' + move.id} style={{ marginBottom: 8 }}>
                <span>{move.title} · {move.minutes} Min.</span>{' '}
                <button type="button" className="small-button" aria-label={move.title + ' auf ' + day + ' verschieben'} onClick={() => onMove(move)}>
                  Auf {day} verschieben
                </button>
              </li>
            })}
          </ul>
          {result.stillOverMinutes > 0 && <p className="field-hint">Danach bleiben {result.stillOverMinutes} Min. Überlastung.</p>}
          <p className="field-hint">Nur erfasste Aufgaben zählen. Feste Uhrzeiten und P1-Aufgaben bleiben unverändert.</p>
        </div>
      )}
      {plannedOverMinutes > 0 && result.moves.length === 0 && <p className="field-hint">Kein passender Verschiebevorschlag. Prüfe feste Aufgaben oder passe ihre Dauer an.</p>}
      <details style={{ marginTop: 0 }}>
        <summary style={{ cursor: 'pointer', fontSize: 13, lineHeight: '44px' }}>Details zur Schätzung</summary>
        <p className="field-hint">20 % Puffer · {result.completedMinutes} Min. bereits verbraucht · {result.estimatedCount} offene Aufgaben automatisch geschätzt. Nicht terminierte Fokusaufgaben sind eine Vorschau, keine festen Termine. Nicht erfasste Termine werden nicht berücksichtigt.</p>
        {conflicts.slice(1).map((conflict, index) => <p key={index}>{conflict.first} / {conflict.second}: {conflict.minutes} Min.</p>)}
        {status !== 'ok' && <p className="field-hint">Verschiebe weniger wichtige Aufgaben oder passe ihre Dauer an. LifeOS ändert nichts ohne dich.</p>}
      </details>
    </section>
  )
}
