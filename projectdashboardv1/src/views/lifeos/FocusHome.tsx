import { ArrowRight, Check, ChevronDown, ChevronRight, Moon, Plus, Search, SquareCheck, Sunrise } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { NumberTicker } from './NumberTicker'
import { parseClockTime } from '../../lib/decision-engine/decisions/task'
import { selectFocusPriorities } from '../../lib/focusPriorities'
import { YoLauncher } from './YoLauncher'
import { nextSteps, type NextStepBoard } from '../../lib/nextSteps'
import { HomeBriefing, type HomeProjects } from './HomeBriefing'
import './focus-home.css'

function readTimes(day: string): Record<string, string> {
  try {
    const stored = JSON.parse(localStorage.getItem('lifeos.home.times') || 'null')
    if (stored?.day === day && stored.times) return stored.times
  } catch { /* Local storage may be disabled. */ }
  return {}
}


type FocusHomeProps = Omit<HomeProjects, 'boards'> & {
  boards: readonly (HomeProjects['boards'][number] & NextStepBoard)[]
  onFinishStep: (boardId: string, taskId: string) => void
  day: string
  name: string
  greeting: string
  gate: string
  briefingReady: boolean
  onSearch: () => void
  anchors: readonly string[]
  anchorsDone: readonly boolean[]
  yoExpanded: boolean
  onOpenYo: (raw: string) => void
  onOpenRoutine: () => void
  onToggleAnchor: (index: number) => void
  onOpenTask: (index: number, title: string) => void
  onAddTask: () => void
  onOverview: () => void
  /** Quiet extra card below the priorities. */
  children?: ReactNode
}

export function FocusHome({
  day, name, greeting, gate, briefingReady, boards, onProject, onInbox, onSearch, anchors, anchorsDone, yoExpanded, onOpenYo, onOpenRoutine,
  onToggleAnchor, onOpenTask, onAddTask, onOverview, onFinishStep, children,
}: FocusHomeProps) {
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [times, setTimes] = useState(() => readTimes(day))
  const [unsaved, setUnsaved] = useState(false)
  const timeKey = (index: number) => JSON.stringify([anchors[index], anchors.slice(0, index).filter(title => title === anchors[index]).length])
  const timeFor = (index: number) => {
    const saved = times[timeKey(index)]
    if (saved !== undefined) return saved
    const clock = parseClockTime(anchors[index])
    return !clock ? '' : clock < '12:00' ? 'am' : clock < '17:00' ? 'noon' : 'pm'
  }
  const [historyOpen, setHistoryOpen] = useState(false)
  const items = selectFocusPriorities(anchors, anchorsDone)
  const active = items.filter(item => !item.done)
  const finished = items.filter(item => item.done)
  const complete = items.length > 0 && active.length === 0
  const listRef = useRef<HTMLUListElement>(null)
  const historyRef = useRef<HTMLButtonElement>(null)
  const reduceMotion = useReducedMotion()
  const steps = nextSteps(boards)
  const nextFocus = useRef(false)

  useLayoutEffect(() => {
    if (!nextFocus.current) return
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLLIElement>('li[data-priority]') ?? [])
    if (nextFocus.current) {
      (rows[0]?.querySelector<HTMLButtonElement>('button') ?? historyRef.current)?.focus({ preventScroll: true })
      nextFocus.current = false
    }
  }, [anchorsDone])

  return (
    <section className="focus-home" aria-label="Heute">
      <div className="focus-home__hero">
        <YoLauncher onOpen={() => setSearchOpen(!searchOpen)} expanded={searchOpen || yoExpanded} variant="hero" />
        <h2>{greeting}{name && <>, <em>{name}</em></>}.</h2>
        {searchOpen && <form className="home-search" onSubmit={event => {
          event.preventDefault()
          onOpenYo(query.trim())
          setSearchOpen(false)
          setQuery('')
        }}>
          <button type="button" aria-label="LifeOS durchsuchen" onClick={onSearch}><Search size={20} /></button>
          <input autoFocus aria-label="Frag YO" placeholder="Frag YO …" value={query} maxLength={2000}
            onChange={event => setQuery(event.target.value)} onKeyDown={event => {
              if (event.key === 'Escape') {
                setSearchOpen(false)
                event.currentTarget.closest('.focus-home__hero')?.querySelector('button')?.focus()
              }
            }} />
          <button type="submit" aria-label="Im YO-Chat öffnen"><ArrowRight size={20} /></button>
        </form>}
        <button type="button" className="home-gate" onClick={onOpenRoutine} aria-label="Routine Mode öffnen" aria-haspopup="dialog">
          {gate === 'Abend-Gate' ? <Moon size={21} /> : <Sunrise size={22} />}
          {gate && <span>{gate}</span>}<ChevronDown size={14} />
        </button>
      </div>

      <section className="focus-home__priorities" aria-labelledby="focus-priorities-title">
        <div className="focus-home__priorities-head">
          <SquareCheck size={19} aria-hidden />
          <h2 id="focus-priorities-title">Meine Tasks</h2>
          <span aria-hidden="true"><NumberTicker value={finished.length} /> von {items.length}</span>
          <span className="sr-only" role="status">{finished.length} von {items.length} abgeschlossen</span>
          <button type="button" className="home-add" aria-label="Tagesaufgabe hinzufügen" onClick={onAddTask}><Plus size={19} /></button>
        </div>
        {unsaved && <p role="status">Die Tageszeit gilt nur für diese Sitzung.</p>}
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
              <motion.li layout={reduceMotion ? false : 'position'} transition={{ layout: { duration: .21, ease: [.23, 1, .32, 1] } }} key={item.index} data-priority={item.index} data-time={timeFor(item.index)} className={index === 0 ? 'is-next' : undefined}>
                <button type="button" className="focus-home__check" aria-label={`${item.title} erledigen`} onClick={event => {
                    nextFocus.current = event.detail === 0
                    onToggleAnchor(item.index)
                  }}>
                  <span aria-hidden="true" />
                </button>
                <button type="button" className="focus-home__task-title" onClick={() => onOpenTask(item.index, item.title)}>
                  <span>{item.title}</span>
                </button>
                <select aria-label={'Tageszeit für ' + item.title} value={timeFor(item.index)}
                  onChange={event => {
                    const updated = {...times, [timeKey(item.index)]: event.target.value}
                    setTimes(updated)
                    try {
                      localStorage.setItem('lifeos.home.times', JSON.stringify({day, times: updated}))
                      setUnsaved(false)
                    } catch { setUnsaved(true) }
                  }}>
                  <option value="">Flexibel</option>
                  <option value="am">Morgens</option>
                  <option value="noon">Mittags</option>
                  <option value="pm">Abends</option>
                </select>
              </motion.li>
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
        {steps.length > 0 && (
          <div className="home-steps" role="group" aria-label="Nächste Schritte aus Projekten">
            {steps.map(({ board, task, position, total }) => (
              <div key={task.id} className="home-step">
                <button type="button" className="focus-home__check" aria-label={`${task.title} erledigen`} onClick={() => onFinishStep(board.id, task.id)}>
                  <span aria-hidden="true" />
                </button>
                <div>
                  <button type="button" className="home-step__project" onClick={() => onProject(board.id)}>{board.label} · Schritt {position} von {total} <ChevronRight size={13} aria-hidden /></button>
                  {task.note
                    ? <details key={task.id}><summary>{task.title}{task.plannedMinutes ? ` · ${task.plannedMinutes} Min.` : ''}</summary><p>{task.note}</p></details>
                    : <p>{task.title}{task.plannedMinutes ? ` · ${task.plannedMinutes} Min.` : ''}</p>}
                </div>
              </div>
            ))}
          </div>
        )}
        <button type="button" className="home-all" onClick={onOverview}>Alle Tasks <ChevronRight size={16} /></button>
      </section>
      {children}
      <HomeBriefing boards={boards} onProject={onProject} onInbox={onInbox} ready={briefingReady} next={active[0]?.title} />
    </section>
  )
}
