import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { DashboardEntry } from '../types/DashboardEntry'
import { buildMonthGrid, monthLabel } from '../lib/calendarGrid'
import { calculateScore } from '../lib/score'
import { fromDateKey, formatLongDate } from '../lib/appDates'
import { SectionTitle, IconButton } from './ui'


export function MonthCalendar({
  today,
  selected,
  entries,
  scoreGoals,
  onSelect,
}: {
  today: string
  selected: string
  entries: DashboardEntry[]
  scoreGoals: { proteinGoal: number; activeHabits: string[] }
  onSelect: (date: string) => void
}) {
  const initial = fromDateKey(selected)
  const [year, setYear] = useState(initial.getFullYear())
  const [monthIndex, setMonthIndex] = useState(initial.getMonth())

  useEffect(() => {
    const date = fromDateKey(selected)
    setYear(date.getFullYear())
    setMonthIndex(date.getMonth())
  }, [selected])

  const entryDates = useMemo(() => new Set(entries.map(entry => entry.date)), [entries])
  const scoresByDate = useMemo(() => {
    const map: Record<string, number> = {}
    for (const entry of entries) {
      map[entry.date] = Math.round(calculateScore(entry, scoreGoals))
    }
    return map
  }, [entries, scoreGoals])

  const cells = buildMonthGrid({ year, monthIndex, today, selected, entryDates, scoresByDate })

  const shiftMonth = (delta: number) => {
    const next = new Date(year, monthIndex + delta, 1)
    setYear(next.getFullYear())
    setMonthIndex(next.getMonth())
  }

  return (
    <section className="card calendar-card">
      <div className="calendar-card__head">
        <SectionTitle eyebrow="Kalender" title={monthLabel(year, monthIndex)} />
        <div className="calendar-card__nav">
          <IconButton label="Vorheriger Monat" onClick={() => shiftMonth(-1)}>
            <ChevronLeft size={16} />
          </IconButton>
          <IconButton label="Nächster Monat" onClick={() => shiftMonth(1)}>
            <ChevronRight size={16} />
          </IconButton>
        </div>
      </div>
      <div className="month-calendar__weekdays" aria-hidden="true">
        {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(label => (
          <span key={label}>{label}</span>
        ))}
      </div>
      <div className="month-calendar" role="grid" aria-label="Monatskalender">
        {cells.map(cell => (
          <button
            type="button"
            key={cell.date}
            className={[
              'month-calendar__cell',
              cell.inMonth ? '' : 'is-outside',
              cell.isToday ? 'is-today' : '',
              cell.isSelected ? 'is-selected' : '',
              cell.hasEntry ? 'has-entry' : '',
            ].filter(Boolean).join(' ')}
            onClick={() => onSelect(cell.date)}
            aria-pressed={cell.isSelected}
            aria-label={`${formatLongDate(cell.date)}${cell.hasEntry ? `, Score ${cell.score}` : ''}`}
          >
            <strong>{fromDateKey(cell.date).getDate()}</strong>
            {cell.hasEntry && <span className="month-calendar__dot" />}
          </button>
        ))}
      </div>
      <p className="field-hint">Tippe einen Tag an, um ihn im Tageskern zu öffnen.</p>
    </section>
  )
}
