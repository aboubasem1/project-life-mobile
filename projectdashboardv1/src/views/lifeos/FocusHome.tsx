import { ArrowUpRight, Check, ChevronDown, ChevronRight, LayoutGrid, Plus, Sunrise } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { selectFocusPriorities } from '../../lib/focusPriorities'
import { YoLauncher } from './YoLauncher'
import './focus-home.css'

type FocusHomeProps = {
  dateLabel: string
  anchors: readonly string[]
  anchorsDone: readonly boolean[]
  yoExpanded: boolean
  onOpenYo: () => void
  onOpenRoutine: () => void
  onToggleAnchor: (index: number) => void
  onOpenTask: (index: number, title: string) => void
  onAddTask: () => void
  onOverview: () => void
}

export function FocusHome({
  dateLabel, anchors, anchorsDone, yoExpanded, onOpenYo, onOpenRoutine,
  onToggleAnchor, onOpenTask, onAddTask, onOverview,
}: FocusHomeProps) {
  const [historyOpen, setHistoryOpen] = useState(false)
  const items = selectFocusPriorities(anchors, anchorsDone)
  const active = items.filter(item => !item.done)
  const finished = items.filter(item => item.done)
  const complete = items.length > 0 && active.length === 0
  const listRef = useRef<HTMLUListElement>(null)
  const historyRef = useRef<HTMLButtonElement>(null)
  const positions = useRef(new Map<string, number>())
  const nextFocus = useRef(false)

  useLayoutEffect(() => {
    if (!positions.current.size && !nextFocus.current) return
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLLIElement>('li[data-priority]') ?? [])
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      rows.forEach(row => {
        const previous = positions.current.get(row.dataset.priority ?? '')
        if (previous === undefined) return
        const delta = previous - row.getBoundingClientRect().top
        if (Math.abs(delta) > 1) row.animate(
          [{ transform: `translateY(${delta}px)` }, { transform: 'translateY(0)' }],
          { duration: 210, easing: 'cubic-bezier(.23,1,.32,1)' },
        )
      })
    }
    positions.current.clear()
    if (nextFocus.current) {
      (rows[0]?.querySelector<HTMLButtonElement>('button') ?? historyRef.current)?.focus({ preventScroll: true })
      nextFocus.current = false
    }
  }, [anchorsDone])

  return (
    <section className="focus-home" aria-label="Heute">
      <header className="focus-home__header">
        <time>{dateLabel}</time>
        <button type="button" className="focus-home__overview" onClick={onOverview}>
          <LayoutGrid size={17} aria-hidden="true" /> Übersicht
        </button>
      </header>

      <div className="focus-home__hero">
        <YoLauncher onOpen={onOpenYo} expanded={yoExpanded} variant="hero" />
        <h2>Was steht an?</h2>
      </div>

      <button type="button" className="focus-home__routine" onClick={onOpenRoutine} aria-label="Routine Mode öffnen" aria-haspopup="dialog">
        <span className="focus-home__routine-icon"><Sunrise size={21} strokeWidth={1.6} aria-hidden="true" /></span>
        <span><strong>Routine Mode</strong><small>Morgen oder Abend</small></span>
        <ChevronRight className="focus-home__routine-arrow" size={19} aria-hidden="true" />
      </button>

      <section className="focus-home__priorities" aria-labelledby="focus-priorities-title">
        <div className="focus-home__priorities-head">
          <h2 id="focus-priorities-title">Heute wichtig</h2>
          <span aria-live="polite">{finished.length} von {items.length}</span>
        </div>
        {items.length > 0 && (
          <div className="focus-home__progress" role="progressbar" aria-label="Abgeschlossene Prioritäten"
            aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={finished.length}>
            {items.map((item, index) => <span key={item.index} className={index < finished.length ? 'is-complete' : ''} />)}
          </div>
        )}

        {!items.length ? (
          <div className="focus-home__empty">
            <p>Heute sind noch keine Tagesprioritäten geplant.</p>
            <button type="button" className="focus-home__add" onClick={onAddTask}><Plus size={16} aria-hidden="true" /> Aufgabe hinzufügen</button>
          </div>
        ) : complete ? (
          <div className="focus-home__complete" role="status">
            <Check size={23} strokeWidth={1.8} aria-hidden="true" />
            <span><strong>Für heute geschafft.</strong><small>Alle Tagesprioritäten sind abgeschlossen.</small></span>
          </div>
        ) : (
          <ul ref={listRef} className="focus-home__tasks">
            {active.map((item, index) => (
              <li key={item.index} data-priority={item.index} className={index === 0 ? 'is-next' : undefined}>
                <button type="button" className="focus-home__check" aria-label={`${item.title} erledigen`} onClick={event => {
                    positions.current = new Map(Array.from(listRef.current?.querySelectorAll<HTMLLIElement>('li[data-priority]') ?? []).map(row => [row.dataset.priority ?? '', row.getBoundingClientRect().top]))
                    nextFocus.current = event.detail === 0
                    onToggleAnchor(item.index)
                  }}>
                  <span aria-hidden="true" />
                </button>
                <button type="button" className="focus-home__task-title" onClick={() => onOpenTask(item.index, item.title)}>
                  <span>{item.title}</span><ArrowUpRight size={15} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {finished.length > 0 && (
          <div className="focus-home__history">
            <button ref={historyRef} type="button" className="focus-home__history-toggle" aria-expanded={historyOpen}
              aria-controls="focus-closed-tasks" onClick={() => setHistoryOpen(open => !open)}>
              Abgeschlossen ({finished.length}) <ChevronDown size={16} aria-hidden="true" />
            </button>
            <ul id="focus-closed-tasks" hidden={!historyOpen}>
              {finished.map(item => (
                <li key={item.index}>
                  <Check size={17} aria-hidden="true" />
                  <span>{item.title}</span>
                  <button type="button" onClick={() => onToggleAnchor(item.index)} aria-label={`${item.title} wieder öffnen`}>Rückgängig</button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <blockquote className="focus-home__quote">„Ein Schritt reicht, wenn er der richtige ist.“</blockquote>
    </section>
  )
}
