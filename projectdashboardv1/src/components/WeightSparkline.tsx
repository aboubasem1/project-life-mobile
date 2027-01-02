import type { buildWeightInsights } from '../lib/healthMetrics'

export function WeightSparkline({
  points,
  insights,
}: {
  points: { date: string; kg: number }[]
  insights: ReturnType<typeof buildWeightInsights>
}) {
  if (points.length === 0) {
    return <p className="field-hint">Noch keine Gewichtseinträge — über YO AI oder eine verbundene Waage erfassen.</p>
  }

  const latest = points[points.length - 1]
  const first = points[0]
  const formatDelta = (value: number | null) => {
    if (value === null) return null
    if (value === 0) return '±0'
    return `${value > 0 ? '+' : ''}${value}`
  }

  const chart = points.length >= 2 ? (() => {
    const width = 320
    const height = 72
    const pad = 6
    const kgs = points.map(point => point.kg)
    const min = Math.min(...kgs)
    const max = Math.max(...kgs)
    const range = Math.max(max - min, 0.2)
    const polyline = points
      .map((point, index) => {
        const x = pad + (index / (points.length - 1)) * (width - pad * 2)
        const y = height - pad - ((point.kg - min) / range) * (height - pad * 2)
        return `${x.toFixed(1)},${y.toFixed(1)}`
      })
      .join(' ')
    return (
      <svg
        className="weight-spark__chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Gewicht von ${first.kg} auf ${latest.kg} kg`}
      >
        <polyline
          fill="none"
          stroke="var(--accent-strong)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polyline}
        />
      </svg>
    )
  })() : null

  return (
    <div className="weight-spark">
      <div className="weight-spark__meta">
        <strong>{latest.kg.toFixed(1)} kg</strong>
        <span>{insights.trendLabel} · {points.length} Einträge</span>
      </div>
      <div className="weight-spark__stats">
        <span>7T {formatDelta(insights.delta7) ?? '—'}</span>
        <span>30T {formatDelta(insights.delta30) ?? '—'}</span>
        <span>
          BMI {insights.bmi !== null ? `${insights.bmi}` : '—'}
          {insights.bmiLabel ? ` · ${insights.bmiLabel}` : ''}
        </span>
      </div>
      {chart}
      {insights.bmi === null && (
        <p className="field-hint">Körpergröße in den Einstellungen setzen für BMI.</p>
      )}
    </div>
  )
}
