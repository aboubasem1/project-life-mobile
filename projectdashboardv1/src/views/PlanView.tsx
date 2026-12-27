import {
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  Pencil,
  Play,
  Plus,
  Trash2,
} from 'lucide-react'
import { SwipeableRow } from '../components/SwipeableRow'
import { suggestCapacityMoves } from '../lib/timeCapacity'
import type { CapacityAssessment, CapacityMove } from '../lib/timeCapacity'
import { CapacityPanel } from '../components/CapacityPanel'
import { DEF_TASKS } from '../lib/habitDefs'
import type { EnergyLevel } from '../lib/habitDefs'
import type { RoutineKey } from '../lib/appSettings'
import { DateStrip } from '../components/DateStrip'
import { SectionTitle, EmptyState, IconButton } from '../components/ui'
import { formatLongDate } from '../lib/appDates'


export function PlanView({
  date,
  today,
  anchors,
  anchorsDone,
  anchorMinutes,
  focusMinutes,
  maxAnchors,
  energy,
  capacity,
  onCapacitySettings,
  onCapacityMove,
  onDateChange,
  onAddTask,
  onAddSuggestion,
  onEditTask,
  onDeleteTask,
  onMoveTask,
  onToggleTask,
  onOpenFocus,
  onExportToCalendar,
}: {
  date: string
  today: string
  anchors: string[]
  anchorsDone: boolean[]
  anchorMinutes: number[]
  focusMinutes: number
  maxAnchors: number
  energy?: EnergyLevel
  capacity: CapacityAssessment & ReturnType<typeof suggestCapacityMoves>
  onCapacityMove: (move: CapacityMove) => void
  onCapacitySettings: () => void
  onDateChange: (date: string) => void
  onAddTask: () => void
  onAddSuggestion: (text: string) => void
  onEditTask: (index: number, value: string) => void
  onDeleteTask: (index: number) => void
  onMoveTask: (index: number, direction: -1 | 1) => void
  onToggleTask: (index: number) => void
  onOpenFocus: (title: string, taskIndex?: number, routineKey?: RoutineKey, overrideMinutes?: number) => void
  onExportToCalendar: (title: string, minutes: number) => Promise<void>
}) {
  const done = anchors.filter((_, index) => Boolean(anchorsDone[index])).length
  const availableSuggestions = DEF_TASKS.filter(t => !anchors.includes(t))
  return (
    <div className="view-stack">
      <DateStrip selected={date} today={today} onChange={onDateChange} />
      <section className="page-intro">
        <div>
          <span className="eyebrow">Plan</span>
          <h2>Ein klarer Tag braucht wenig.</h2>
          <p>
            {energy === 'low'
              ? `Bei niedriger Energie maximal ${maxAnchors} Anker.`
              : energy === 'okay'
                ? `Machbarer Tag: maximal ${maxAnchors} Anker.`
                : `Ordne nur die Aufgaben, die heute wirklich zählen. Maximal ${maxAnchors}.`}
          </p>
        </div>
        <button type="button" className="primary-button" onClick={onAddTask} disabled={anchors.length >= maxAnchors}>
          <Plus size={17} /> Neue Aufgabe
        </button>
      </section>

      <CapacityPanel result={capacity} onSettings={onCapacitySettings} onMove={onCapacityMove} />
      <div className="plan-layout">
        <section className="card plan-list-card">
          <SectionTitle
            eyebrow={formatLongDate(date)}
            title="Tagesanker"
            action={<span className="counter-pill">{done}/{anchors.length}</span>}
          />
          {anchors.length === 0 ? (
            <EmptyState
              title="Der Plan ist noch leer"
              text="Beginne mit einer einzigen Aufgabe, die den Tag spürbar besser macht."
              action={
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', maxWidth: 400 }}>
                  <button type="button" className="primary-button" onClick={onAddTask} disabled={anchors.length >= maxAnchors}><Plus size={16} /> Eigene Aufgabe</button>
                  <p style={{ margin: '8px 0 6px', fontSize: 11, color: 'var(--text-muted)', textAlign: 'left' }}>Schnell hinzufügen:</p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {availableSuggestions.slice(0, 5 - anchors.length).map(t => (
                      <button key={t} type="button" className="small-button" onClick={() => onAddSuggestion(t)}>
                        <Plus size={12} /> {t}
                      </button>
                    ))}
                  </div>
                </div>
              }
            />
          ) : (
            <div className="editable-task-list">
              {anchors.map((task, index) => {
                const isDone = Boolean(anchorsDone[index])
                const taskMinutes = anchorMinutes[index] ?? focusMinutes
                return (
                  <SwipeableRow
                    key={`${task}-${index}`}
                    leftLabel={isDone ? 'Offen' : 'Erledigt'}
                    rightLabel="Nach unten"
                    onSwipeLeft={() => onToggleTask(index)}
                    onSwipeRight={index < anchors.length - 1 ? () => onMoveTask(index, 1) : undefined}
                  >
                    <div className={isDone ? 'editable-task is-done' : 'editable-task'}>
                      <button
                        type="button"
                        className="task-check"
                        onClick={() => onToggleTask(index)}
                        aria-pressed={isDone}
                        aria-label={isDone ? `${task} als offen markieren` : `${task} erledigen`}
                      >
                        {isDone ? <Check size={17} /> : <Circle size={17} />}
                      </button>
                      <div className="editable-task__content">
                        <strong>{task}</strong>
                        <span>{taskMinutes} Min. Fokus · Position {index + 1}</span>
                      </div>
                      <div className="editable-task__actions">
                        <IconButton label="Nach oben" onClick={() => onMoveTask(index, -1)} disabled={index === 0}>
                          <ChevronUp size={15} />
                        </IconButton>
                        <IconButton label="Nach unten" onClick={() => onMoveTask(index, 1)} disabled={index === anchors.length - 1}>
                          <ChevronDown size={15} />
                        </IconButton>
                        <IconButton label="Fokus starten" onClick={() => onOpenFocus(task, index, undefined, taskMinutes)}>
                          <Play size={15} />
                        </IconButton>
                        {!isDone && (
                          <IconButton
                            label="In Kalender"
                            onClick={() => { void onExportToCalendar(task, taskMinutes) }}
                          >
                            <CalendarPlus size={15} />
                          </IconButton>
                        )}
                        <IconButton label="Bearbeiten" onClick={() => onEditTask(index, task)}>
                          <Pencil size={15} />
                        </IconButton>
                        <IconButton label="Löschen" onClick={() => onDeleteTask(index)} className="icon-button--danger">
                          <Trash2 size={15} />
                        </IconButton>
                      </div>
                    </div>
                  </SwipeableRow>
                )
              })}
            </div>
          )}
        </section>

        <aside className="plan-side">
          <section className="card calming-note">
            <div className="calming-note__art" aria-hidden="true"><span /></div>
            <h3>Weniger Reibung</h3>
            <p>Eine Aufgabe darf klein formuliert sein. „10 Minuten anfangen“ zählt. Standard-Fokus stellst du in den Einstellungen ein.</p>
          </section>
        </aside>
      </div>
    </div>
  )
}
