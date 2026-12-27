import { ChevronLeft, ChevronRight } from 'lucide-react'
import { addDays, fromDateKey, formatLongDate } from '../lib/appDates'
import { IconButton } from './ui'


export function DateStrip({
  selected,
  today,
  maxDate,
  onChange,
}: {
  selected: string
  today: string
  maxDate?: string
  onChange: (date: string) => void
}) {
  const days = Array.from({ length: 7 }, (_, index) => addDays(selected, index - 3))
  return (
    <div className="date-strip-wrap">
      <IconButton label="Vorheriger Tag" onClick={() => onChange(addDays(selected, -1))}>
        <ChevronLeft size={18} />
      </IconButton>
      <div className="date-strip" role="list" aria-label="Wochenauswahl">
        {days.map(day => {
          const date = fromDateKey(day)
          const isSelected = day === selected
          const isToday = day === today
          const isDisabled = Boolean(maxDate && day > maxDate)
          return (
            <button
              type="button"
              role="listitem"
              key={day}
              className={`date-chip${isSelected ? ' is-selected' : ''}${isToday ? ' is-today' : ''}`}
              onClick={() => onChange(day)}
              aria-pressed={isSelected}
              aria-label={formatLongDate(day)}
              disabled={isDisabled}
            >
              <span>{new Intl.DateTimeFormat('de-DE', { weekday: 'short' }).format(date).replace('.', '')}</span>
              <strong>{date.getDate()}</strong>
            </button>
          )
        })}
      </div>
      <IconButton
        label="Nächster Tag"
        onClick={() => onChange(addDays(selected, 1))}
        disabled={Boolean(maxDate && selected >= maxDate)}
      >
        <ChevronRight size={18} />
      </IconButton>
    </div>
  )
}
