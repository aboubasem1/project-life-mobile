import type { FormEvent, ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { ChevronDown, Leaf } from 'lucide-react'
import {
  LIFE_AREAS,
  areaLabel,
  parseLifeArea,
  type AreaFilter,
  type AreaSource,
  type LifeAreaKey,
} from '../../lib/lifeos'

export function LifeOsPage({
  eyebrow,
  title,
  action,
  children,
}: {
  eyebrow?: string
  title: string
  action?: ReactNode
  children: ReactNode
}) {
  const reduced = useReducedMotion()
  return (
    <motion.div className="view-stack lifeos-page" initial={reduced ? false : { opacity: .97 }} animate={{ opacity: 1 }} transition={{ duration: .18, ease: [.23, 1, .32, 1] }}>
      <div className="page-intro">
        <div>
          {eyebrow && <span className="eyebrow">{eyebrow}</span>}
          <h2>{title}</h2>
        </div>
        {action && <div className="lifeos-page__action">{action}</div>}
      </div>
      {children}
    </motion.div>
  )
}

export function LifeOsEmpty({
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
      <div className="empty-state__icon"><Leaf size={22} aria-hidden="true" /></div>
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  )
}

/** Shared secondary content: native keyboard disclosure, no unmount or data loss. */
export function LifeOsDisclosure({ title, children, className = '', defaultOpen = false }: { title: ReactNode; children: ReactNode; className?: string; defaultOpen?: boolean }) {
  return <details open={defaultOpen} className={`card lifeos-disclosure lifeos-disclosure--shared ${className}`}>
    <summary><span>{title}</span><ChevronDown size={17} aria-hidden="true" /></summary>
    <div className="lifeos-disclosure__body">{children}</div>
  </details>
}

/** Real progress only; no simulated activity or decorative counters. */
export function LifeOsProgress({ value, label, detail }: { value: number; label: string; detail?: ReactNode }) {
  const reduced = useReducedMotion()
  const bounded = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0
  return <div className="lifeos-progress">
    <div className="lifeos-progress__head"><strong>{label}</strong><span>{Math.round(bounded)}%</span></div>
    <div className="lifeos-progress__track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={bounded}>
      <motion.span initial={false} animate={{ scaleX: bounded / 100 }} transition={{ duration: reduced ? 0 : .21, ease: [.23, 1, .32, 1] }} />
    </div>
    {detail != null && <small className="field-hint">{detail}</small>}
  </div>
}

export function Field({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <label className="text-field">
      <span>{label}</span>
      {children}
    </label>
  )
}

export function ChipRow({ children }: { children: ReactNode }) {
  return <div className="lifeos-chip-row">{children}</div>
}

export function preventEmptySubmit(event: FormEvent, value: string): boolean {
  event.preventDefault()
  return Boolean(value.trim())
}

export function LifeAreaSelect({
  value,
  inherited,
  source,
  onChange,
  compact = false,
}: {
  value?: LifeAreaKey | null
  inherited?: LifeAreaKey | null
  source?: AreaSource
  onChange: (next: LifeAreaKey | undefined) => void
  compact?: boolean
}) {
  const hint = !value && inherited
    ? `Geerbt: ${areaLabel(inherited)}${source && source !== 'unclassified' ? '' : ''}`
    : !value
      ? 'Ohne Bereich'
      : undefined

  return (
    <label className={compact ? 'life-area-select life-area-select--compact' : 'text-field life-area-select'}>
      {!compact && <span>Bereich</span>}
      <select
        aria-label="Life Area"
        value={value ?? ''}
        onChange={event => onChange(parseLifeArea(event.target.value))}
      >
        <option value="">{inherited ? `Geerbt · ${areaLabel(inherited)}` : 'Ohne Bereich'}</option>
        {LIFE_AREAS.map(area => (
          <option key={area.key} value={area.key}>{area.name}</option>
        ))}
      </select>
      {!compact && hint && <small className="field-hint">{hint}</small>}
    </label>
  )
}

export function LifeAreaFilter({
  value,
  onChange,
}: {
  value: AreaFilter
  onChange: (next: AreaFilter) => void
}) {
  const options: Array<{ id: AreaFilter; label: string }> = [
    { id: 'all', label: 'Alle' },
    ...LIFE_AREAS.map(area => ({ id: area.key as AreaFilter, label: area.name })),
    { id: 'unclassified', label: 'Ohne Bereich' },
  ]
  return (
    <div className="life-area-filter" role="group" aria-label="Nach Bereich filtern">
      {options.map(option => (
        <button
          key={option.id}
          type="button"
          className={value === option.id ? 'life-area-chip is-active' : 'life-area-chip'}
          aria-pressed={value === option.id}
          data-area={option.id}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function LifeAreaMark({
  area,
  inherited = false,
}: {
  area?: LifeAreaKey | null
  inherited?: boolean
}) {
  return (
    <span className="life-area-mark" data-area={area ?? 'unclassified'}>
      <span className="life-area-dot" aria-hidden="true" />
      {areaLabel(area)}{inherited ? ' · geerbt' : ''}
    </span>
  )
}
