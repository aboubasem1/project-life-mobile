import { useState } from 'react'
import type { FormEvent } from 'react'
import { Check, X } from 'lucide-react'
import { taskDuration } from '../lib/timeCapacity'
import type { DashboardPlusTask } from '../lib/lab/types'
import { clampNumber } from '../lib/appDates'
import { useModalBehavior } from '../hooks/useModalBehavior'
import { IconButton } from './ui'
import { TASK_FOCUS_DURATIONS } from '../lib/focusSession'


export function TaskDurationField({ task, onChange }: { task: DashboardPlusTask; onChange: (minutes: number | undefined) => void }) {
  return <label className="field-hint" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
    Dauer (Min.)
    <input className="dashboard-plus-input" style={{ width: 72 }} type="number" min={1} max={1440} step={1} value={task.plannedMinutes ?? ''} placeholder={String(taskDuration(task))} aria-label={'Dauer in Minuten: ' + task.title} onChange={event => { const n = Number(event.target.value); onChange(n > 0 && n <= 1440 ? Math.round(n) : undefined) }} />
    {task.plannedMinutes == null && 'geschätzt'}
  </label>
}

export function TaskEditor({
  initialValue,
  initialMinutes,
  isEditing,
  onClose,
  onSave,
}: {
  initialValue: string
  initialMinutes: number
  isEditing: boolean
  onClose: () => void
  onSave: (value: string, minutes: number) => void
}) {
  const [value, setValue] = useState(initialValue)
  const [minutes, setMinutes] = useState(() => clampNumber(initialMinutes, 5, 120))
  useModalBehavior(onClose)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    onSave(value, minutes)
  }
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={event => event.target === event.currentTarget && onClose()}>
      <form className="modal modal--small" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="task-editor-title">
        <div className="modal-header">
          <div>
            <span className="eyebrow">Tagesanker</span>
            <h2 id="task-editor-title">{isEditing ? 'Aufgabe bearbeiten' : 'Neue Aufgabe'}</h2>
          </div>
          <IconButton label="Schließen" onClick={onClose}><X size={18} /></IconButton>
        </div>
        <label className="text-field">
          <span>Aufgabe</span>
          <input autoFocus value={value} onChange={event => setValue(event.target.value)} maxLength={120} placeholder="Zum Beispiel: Creatine bestellen" />
        </label>
        <div className="task-editor-duration">
          <span className="task-editor-duration__label">Fokusdauer</span>
          <div className="duration-grid">
            {TASK_FOCUS_DURATIONS.map(option => (
              <button
                type="button"
                key={option}
                className={minutes === option ? 'duration-button is-active' : 'duration-button'}
                onClick={() => setMinutes(option)}
                aria-pressed={minutes === option}
              >
                <strong>{option}</strong>
                <span>Min.</span>
              </button>
            ))}
          </div>
          <label className="text-field">
            <span>Eigene Minuten</span>
            <input
              type="number"
              min={5}
              max={120}
              step={5}
              value={minutes}
              onChange={event => setMinutes(clampNumber(Number(event.target.value) || 25, 5, 120))}
            />
          </label>
        </div>
        <p className="field-hint">Formuliere so klein, dass du ohne Nachdenken anfangen kannst.</p>
        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={onClose}>Abbrechen</button>
          <button type="submit" className="primary-button" disabled={!value.trim()}><Check size={17} /> Speichern</button>
        </div>
      </form>
    </div>
  )
}
