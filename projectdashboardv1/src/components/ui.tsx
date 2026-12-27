import { useEffect, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { Check, Leaf } from 'lucide-react'
import { SHOPPING_ICON_MAP, shoppingIconKey, PRIORITY_META } from '../lib/lab/state'
import { parseSleepDurationParts, formatSleepDurationLabel } from '../lib/habitDefs'
import { clampNumber } from '../lib/appDates'
import type { DashboardPlusPriority } from '../lib/lab/types'


export function ShoppingItemIcon({ icon }: { icon: string }) {
  const Icon = SHOPPING_ICON_MAP[shoppingIconKey(icon)]
  return <Icon size={16} />
}

export function SoftDurationInput({
  value,
  onChange,
}: {
  value: string
  onChange: (next: string) => void
}) {
  const [hours, setHours] = useState(() => parseSleepDurationParts(value).hours)
  const [minutes, setMinutes] = useState(() => parseSleepDurationParts(value).minutes)
  const [confirmed, setConfirmed] = useState(() => Boolean(value))
  const [pulse, setPulse] = useState(false)

  useEffect(() => {
    const parts = parseSleepDurationParts(value)
    setHours(parts.hours)
    setMinutes(parts.minutes)
    setConfirmed(Boolean(value))
  }, [value])

  const confirm = () => {
    const next = formatSleepDurationLabel(Number(hours) || 0, Number(minutes) || 0)
    onChange(next)
    setConfirmed(Boolean(next))
    if (!next) return
    setPulse(true)
    window.setTimeout(() => setPulse(false), 420)
  }

  return (
    <div
      className={[
        'soft-duration',
        confirmed ? 'is-confirmed' : '',
        pulse ? 'is-pulse' : '',
      ].filter(Boolean).join(' ')}
    >
      <label className="soft-duration__field">
        <input
          inputMode="numeric"
          pattern="[0-9]*"
          value={hours}
          placeholder="0"
          aria-label="Stunden"
          onChange={event => setHours(event.target.value.replace(/\D/g, '').slice(0, 2))}
          onKeyDown={event => {
            if (event.key === 'Enter') confirm()
          }}
        />
        <span>Std.</span>
      </label>
      <label className="soft-duration__field">
        <input
          inputMode="numeric"
          pattern="[0-9]*"
          value={minutes}
          placeholder="0"
          aria-label="Minuten"
          onChange={event => {
            const digits = event.target.value.replace(/\D/g, '').slice(0, 2)
            if (digits === '') {
              setMinutes('')
              return
            }
            setMinutes(String(Math.min(59, Number(digits))))
          }}
          onKeyDown={event => {
            if (event.key === 'Enter') confirm()
          }}
        />
        <span>Min.</span>
      </label>
      <button
        type="button"
        className="soft-duration__confirm"
        onClick={confirm}
        aria-label="Dauer bestätigen"
      >
        <Check size={20} strokeWidth={2.5} />
      </button>
    </div>
  )
}

export function IconButton({
  label,
  children,
  onClick,
  disabled,
  className = '',
}: {
  label: string
  children: ReactNode
  onClick: () => void
  disabled?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      className={`icon-button ${className}`}
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  )
}

export function ProgressRing({ value, size = 72 }: { value: number; size?: number }) {
  const safeValue = clampNumber(Math.round(value), 0, 100)
  return (
    <div
      className="progress-ring"
      style={{
        width: size,
        height: size,
        background: `conic-gradient(var(--accent-strong) ${safeValue * 3.6}deg, var(--track) 0deg)`,
      }}
      aria-label={`${safeValue} Prozent Fortschritt`}
      role="img"
    >
      <div className="progress-ring__inner">
        <strong>{safeValue}%</strong>
        <span>heute</span>
      </div>
    </div>
  )
}

export function SectionTitle({
  eyebrow,
  title,
  action,
}: {
  eyebrow?: string
  title: string
  action?: ReactNode
}) {
  return (
    <div className="section-title">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h2>{title}</h2>
      </div>
      {action}
    </div>
  )
}

export function PriorityBadge({ priority, onCycle }: { priority: DashboardPlusPriority; onCycle: () => void }) {
  const meta = PRIORITY_META[priority] ?? PRIORITY_META.p3
  return (
    <button
      type="button"
      className="priority-badge"
      style={{ '--priority-color': meta.color } as CSSProperties}
      onClick={onCycle}
      aria-label={`Priorität ${meta.label} — klicken zum Ändern`}
      title={`Priorität ${meta.label}`}
    >
      {meta.label}
    </button>
  )
}

export function EmptyState({
  title,
  text,
  action,
}: {
  title: string
  text: string
  action?: ReactNode
}) {
  return (
    <div className="empty-state">
      <div className="empty-state__icon">
        <Leaf size={22} />
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  )
}

export function NumberField({
  label,
  value,
  unit,
  step,
  min = 0,
  max,
  placeholder,
  onChange,
}: {
  label: string
  value: number
  unit?: string
  step?: number
  min?: number
  max?: number
  placeholder?: string
  onChange: (value: number) => void
}) {
  return (
    <label className="number-field">
      <span>{label}</span>
      <div>
        <input
          type="number"
          value={value || ''}
          min={min}
          max={max}
          step={step}
          placeholder={placeholder}
          onChange={event => onChange(Number(event.target.value) || 0)}
        />
        {unit && <strong>{unit}</strong>}
      </div>
    </label>
  )
}
