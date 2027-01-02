/** Scores of a week, month or year for the review screen. Days without an entry stay empty. */

export type Period = 'week' | 'month' | 'year'

export type PeriodStats = {
  /** First day of the range. */
  start: string
  days: number
  bars: Array<{ key: string; label: string; value: number | null }>
  average: number | null
  previousAverage: number | null
  best: { date: string; score: number } | null
}

const DAY = 86_400_000
const utc = (date: string) => Date.parse(`${date}T00:00:00Z`)
const key = (time: number) => new Date(time).toISOString().slice(0, 10)
const mean = (values: number[]) => values.length
  ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
  : null
const weekday = new Intl.DateTimeFormat('de-DE', { weekday: 'short', timeZone: 'UTC' })
const month = new Intl.DateTimeFormat('de-DE', { month: 'short', timeZone: 'UTC' })

/** A year is the current month and the eleven before it, so every bar is a whole month. */
function startOf(today: string, period: Period, back = 0): string {
  if (period !== 'year') return key(utc(today) - ((period === 'week' ? 7 : 30) * (back + 1) - 1) * DAY)
  const [year, monthNumber] = today.split('-').map(Number)
  return key(Date.UTC(year, monthNumber - 12 * (back + 1), 1))
}

export function periodStats(scores: ReadonlyMap<string, number>, today: string, period: Period): PeriodStats {
  const start = startOf(today, period)
  const previousStart = startOf(today, period, 1)
  const inRange = (from: string, to: string) => [...scores].filter(([date]) => date >= from && date < to)
  const current = inRange(start, key(utc(today) + DAY))
  const days = Math.round((utc(today) - utc(start)) / DAY) + 1
  const bars = period === 'year'
    ? Array.from({ length: 12 }, (_, index) => {
        const [year, first] = start.split('-').map(Number)
        const time = Date.UTC(year, first - 1 + index, 1)
        const id = key(time).slice(0, 7)
        return { key: id, label: month.format(time).replace('.', '').slice(0, 3), value: mean(current.filter(([date]) => date.startsWith(id)).map(([, score]) => score)) }
      })
    : Array.from({ length: days }, (_, index) => {
        const time = utc(start) + index * DAY
        const date = key(time)
        const label = period === 'week'
          ? weekday.format(time).replace('.', '')
          : (days - 1 - index) % 7 === 0 ? String(Number(date.slice(8))) : ''
        return { key: date, label, value: scores.get(date) ?? null }
      })
  return {
    start,
    days,
    bars,
    average: mean(current.map(([, score]) => score)),
    previousAverage: mean(inRange(previousStart, start).map(([, score]) => score)),
    best: current.reduce<PeriodStats['best']>((best, [date, score]) => !best || score > best.score || (score === best.score && date < best.date) ? { date, score } : best, null),
  }
}
