import { useState } from 'react'
import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import { Segmented } from '../components/IosControls'
import { periodStats, type Period } from '../lib/periodStats'

const PERIODS = [
  { id: 'week', label: 'Woche' },
  { id: 'month', label: 'Monat' },
  { id: 'year', label: 'Jahr' },
] as const

const BEFORE: Record<Period, string> = { week: 'der Vorwoche', month: 'den 30 Tagen davor', year: 'dem Jahr davor' }

/** One answer first: how did the period go. Everything else on the screen stays below it. */
export function ReviewSummary({ scores, today, sleepHours, weight }: {
  scores: ReadonlyMap<string, number>
  today: string
  sleepHours: (days: number) => number | null
  weight: (days: number) => Array<{ kg: number }>
}) {
  const [period, setPeriod] = useState<Period>('week')
  const stats = periodStats(scores, today, period)
  const delta = stats.average !== null && stats.previousAverage !== null ? stats.average - stats.previousAverage : 0
  const sleep = sleepHours(stats.days)
  const weights = weight(stats.days)
  const latest = weights.at(-1)?.kg
  const change = latest === undefined ? 0 : Math.round((latest - weights[0].kg) * 10) / 10
  const bestLabel = stats.best && new Date(`${stats.best.date}T12:00:00`).toLocaleDateString('de-DE', period === 'week' ? { weekday: 'long' } : { day: 'numeric', month: 'short' })
  const number = (value: number) => value.toLocaleString('de-DE')

  return (
    <>
      <div className="review-period"><Segmented label="Zeitraum" value={period} options={PERIODS} onChange={setPeriod} /></div>
      <section className="card review-summary" aria-label="Zusammenfassung">
        <div className="review-summary__head">
          <div>
            <strong>{stats.average === null ? '–' : `${stats.average} %`}</strong>
            <span>{stats.average === null ? 'Noch keine Einträge' : 'im Schnitt'}</span>
          </div>
          {delta !== 0 && (
            <p>
              {delta > 0 ? <ArrowUpRight size={16} aria-hidden="true" /> : <ArrowDownRight size={16} aria-hidden="true" />}
              {Math.abs(delta)} {Math.abs(delta) === 1 ? 'Punkt' : 'Punkte'} {delta > 0 ? 'über' : 'unter'} {BEFORE[period]}
            </p>
          )}
        </div>
        <div className="review-bars" data-period={period} role="img"
          aria-label={stats.bars.filter(bar => bar.value !== null).map(bar => `${bar.label || bar.key}: ${bar.value} %`).join(', ') || 'Keine Werte'}>
          {stats.bars.map(bar => (
            <div key={bar.key}>
              <span>{bar.value !== null && <i style={{ height: `${Math.max(bar.value, 3)}%` }} />}</span>
              <small>{bar.label}</small>
            </div>
          ))}
        </div>
        <dl className="review-facts">
          <div><dt>Bester Tag</dt><dd>{stats.best ? bestLabel : '–'}</dd><dd>{stats.best ? `${stats.best.score} %` : ''}</dd></div>
          <div><dt>Schlaf</dt><dd>{sleep === null ? '–' : `${number(sleep)} h`}</dd><dd>{sleep === null ? '' : 'pro Nacht'}</dd></div>
          <div><dt>Gewicht</dt><dd>{latest === undefined ? '–' : `${number(latest)} kg`}</dd><dd>{change === 0 ? '' : `${change > 0 ? '+' : '−'}${number(Math.abs(change))} kg`}</dd></div>
        </dl>
      </section>
    </>
  )
}
