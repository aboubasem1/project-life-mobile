import { useState } from 'react'
import type { FormEvent } from 'react'
import { Check, X } from 'lucide-react'
import { useModalBehavior } from '../hooks/useModalBehavior'
import { parseQuickAdd, describeQuickAdd } from '../lib/quickAdd'
import { IconButton } from './ui'


export function QuickAddModal({
  onClose,
  onSubmitTask,
  onSubmitWeight,
  onSubmitCalories,
  onSubmitProtein,
  onSubmitFat,
  onSubmitCarbs,
  onSubmitFiber,
  onSubmitWater,
  onSubmitSteps,
}: {
  onClose: () => void
  onSubmitTask: (title: string) => void
  onSubmitWeight: (value: number) => void
  onSubmitCalories: (value: number) => void
  onSubmitProtein: (value: number) => void
  onSubmitFat: (value: number) => void
  onSubmitCarbs: (value: number) => void
  onSubmitFiber: (value: number) => void
  onSubmitWater: (value: number) => void
  onSubmitSteps: (value: number) => void
}) {
  const [value, setValue] = useState('')
  useModalBehavior(onClose)

  const parsed = parseQuickAdd(value)
  const preview = value.trim() === ''
    ? 'Erkennt Gewicht, kcal, Protein, Fett, KH, Ballaststoffe, Wasser und Schritte — sonst wird eine Aufgabe daraus.'
    : describeQuickAdd(parsed)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!value.trim()) return
    switch (parsed.kind) {
      case 'weight':
        onSubmitWeight(parsed.value)
        return
      case 'calories':
        onSubmitCalories(parsed.value)
        return
      case 'protein':
        onSubmitProtein(parsed.value)
        return
      case 'fat':
        onSubmitFat(parsed.value)
        return
      case 'carbs':
        onSubmitCarbs(parsed.value)
        return
      case 'fiber':
        onSubmitFiber(parsed.value)
        return
      case 'water':
        onSubmitWater(parsed.value)
        return
      case 'steps':
        onSubmitSteps(parsed.value)
        return
      case 'task':
        onSubmitTask(parsed.title)
        return
      default: {
        const _exhaustive: never = parsed
        return _exhaustive
      }
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={event => event.target === event.currentTarget && onClose()}>
      <form className="modal modal--small" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="quick-add-title">
        <div className="modal-header">
          <div>
            <span className="eyebrow">Quick Add</span>
            <h2 id="quick-add-title">Was gibt's?</h2>
          </div>
          <IconButton label="Schließen" onClick={onClose}><X size={18} /></IconButton>
        </div>
        <label className="text-field">
          <span>Eintrag</span>
          <input autoFocus value={value} onChange={event => setValue(event.target.value)} maxLength={120} placeholder="z. B. „74.2kg“ oder „Zahnarzt anrufen“" />
        </label>
        <p className="field-hint">{preview}</p>
        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={onClose}>Abbrechen</button>
          <button type="submit" className="primary-button" disabled={!value.trim()}><Check size={17} /> Hinzufügen</button>
        </div>
      </form>
    </div>
  )
}
