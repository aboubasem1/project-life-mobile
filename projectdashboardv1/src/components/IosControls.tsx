import { useId } from 'react'
import { Check } from 'lucide-react'

/**
 * Native inputs in iOS shapes, so keyboard, screen readers and forms keep working.
 * Two to five short options: Segmented. On or off: SwitchRow. Longer lists: CheckRow.
 */
export function Segmented<T extends string>({ label, value, options, disabled, onChange }: {
  label: string
  value: T
  options: ReadonlyArray<{ id: T; label: string }>
  disabled?: boolean
  onChange: (next: T) => void
}) {
  const name = useId()
  return (
    <fieldset className="ios-segmented" disabled={disabled}>
      <legend>{label}</legend>
      <div>
        {options.map(option => (
          <label key={option.id}>
            <input type="radio" name={name} checked={option.id === value} onChange={() => onChange(option.id)} />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function SwitchRow({ label, hint, checked, disabled, onChange }: {
  label: string
  hint?: string
  checked: boolean
  disabled?: boolean
  onChange: (next: boolean) => void
}) {
  const hintId = useId()
  return (
    <label className="ios-row">
      <span><strong>{label}</strong>{hint && <small id={hintId}>{hint}</small>}</span>
      <input type="checkbox" role="switch" className="ios-switch" aria-label={label} aria-describedby={hint ? hintId : undefined}
        checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)} />
    </label>
  )
}

/** One choice of a list, marked with a check. Put rows with the same `name` into one `ios-group`. */
export function CheckRow({ name, label, hint, checked, disabled, onSelect }: {
  name: string
  label: string
  hint?: string
  checked: boolean
  disabled?: boolean
  onSelect: () => void
}) {
  const hintId = useId()
  return (
    <label className="ios-row ios-row--check">
      <span><strong>{label}</strong>{hint && <small id={hintId}>{hint}</small>}</span>
      <input type="radio" name={name} aria-label={label} aria-describedby={hint ? hintId : undefined} checked={checked} disabled={disabled} onChange={onSelect} />
      <Check size={19} aria-hidden />
    </label>
  )
}
