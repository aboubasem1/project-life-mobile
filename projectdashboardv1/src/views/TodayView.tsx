import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronRight, Circle, LayoutGrid, RotateCcw, Sun } from 'lucide-react'
import type { DashboardEntry } from '../types/DashboardEntry'
import { buildMonthGrid } from '../lib/calendarGrid'
import { filterHabitsForDate } from '../lib/habitSchedule'
import type { MorningRitualStepId } from '../lib/morningGate'
import { defaultAdaptiveLifeConfig, applyNowDedupePolicy } from '../lib/adaptive-core'
import {
  assessDailyProgress,
  eveningOwnedHabitKeys,
  eveningRemaining,
  isHabitRelevantNow,
  nowChipLabel,
  overviewSlot,
  ritualOwnedHabitKeys,
  ritualRemaining,
  selectNowItems,
  selectOverviewItems,
  shouldShowDailyClose,
  weekDateKeys,
} from '../lib/dailyFlow'
import type { DaySlot, NowItem } from '../lib/dailyFlow'
import { loadBodyMeasurements, selectTodayWeight } from '../lib/bodyMeasurement'
import { defaultHabitKind, isHabitComplete, isHabitKey } from '../lib/habitKinds'
import { assessDayCompleteness } from '../lib/dayClose'
import {
  canUndoEntryPatch,
  canUndoRitualStep,
  eventsForDate,
  formatEventTime,
  sourceLabel,
  summarizeDailyEvent,
} from '../lib/dailyEvents'
import type { DailyEvent, EntryPatchEvent } from '../lib/dailyEvents'
import type { AppSettings, RoutineKey } from '../lib/appSettings'
import { DAILY_HABITS } from '../lib/habitDefs'
import type { HabitDef } from '../lib/habitDefs'
import { formatLongDate } from '../lib/appDates'
import { SectionTitle, EmptyState } from '../components/ui'


export function TodayView({
  entry,
  entries,
  date,
  today,
  settings,
  anchors,
  anchorsDone,
  anchorMinutes,
  onDateChange,
  onUpdate,
  onToggleAnchor,
  onOpenFocus,
  ritualLock = null,
  onContinueRitualTodos,
  onReopenMorningGate,
  onOpenRoutineMode,
  ritualEnabled = false,
  ritualSkipped = false,
  ritualSteps = [],
  ritualDoneSteps = [],
  onOpenEveningGate,
  dailyEvents = [],
  onUndoDailyEvent,
  onUndoRitualEvent,
  runHint,
}: {
  entry: DashboardEntry
  entries: DashboardEntry[]
  date: string
  today: string
  settings: AppSettings
  anchors: string[]
  anchorsDone: boolean[]
  anchorMinutes: number[]
  streakByKey: Record<string, number>
  onDateChange: (date: string) => void
  onUpdate: (patch: Partial<DashboardEntry>) => void
  onToggleAnchor: (index: number) => void
  onEditTask: (index: number, value: string) => void
  onAddTask: () => void
  onOpenFocus: (title: string, taskIndex?: number, routineKey?: RoutineKey, overrideMinutes?: number) => void
  onReorderHabits: (ids: string[]) => void
  highlightQuickNote?: boolean
  onQuickNoteHighlightHandled?: () => void
  onExportToCalendar: (title: string, minutes: number) => Promise<void>
  ritualLock?: 'todos' | null
  onContinueRitualTodos?: () => void
  onReopenMorningGate?: () => void
  onOpenRoutineMode?: () => void
  ritualEnabled?: boolean
  ritualSkipped?: boolean
  ritualSteps?: MorningRitualStepId[]
  ritualDoneSteps?: MorningRitualStepId[]
  onOpenEveningGate?: () => void
  dailyEvents?: DailyEvent[]
  onUndoDailyEvent?: (event: EntryPatchEvent) => void
  onUndoRitualEvent?: (event: DailyEvent) => void
  syncLabel?: string
  syncStatus?: string
  runHint?: { reason: string; onOpen: () => void }
}) {
  const [timelineOpen, setTimelineOpen] = useState(false)
  const [overviewOpen, setOverviewOpen] = useState(false)
  const [overviewRange, setOverviewRange] = useState<'today' | 'week' | 'month'>('today')
  const [rangeOpen, setRangeOpen] = useState(false)
  const [protocolOpen, setProtocolOpen] = useState(false)
  const rangeRef = useRef<HTMLDivElement>(null)
  const energy = entry.energyLevel

  useEffect(() => {
    if (!rangeOpen) return
    const onPointer = (event: PointerEvent) => {
      if (rangeRef.current && !rangeRef.current.contains(event.target as Node)) {
        setRangeOpen(false)
      }
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setRangeOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [rangeOpen])
  const dayEvents = eventsForDate(dailyEvents, date).slice(0, 12)
  const completeness = assessDayCompleteness({
    entry,
    activeHabits: settings.activeHabits,
    habitSchedules: settings.habitSchedules,
    focusMinutes: settings.focusMinutes,
    hour: date === today ? new Date().getHours() : 20,
    hiddenChecks: settings.eveningGate.hiddenChecks,
  })
  const habitGoals = {
    proteinGoal: settings.proteinGoal,
    focusMinutes: settings.focusMinutes,
    softMinutes: energy === 'low' ? 2 : undefined,
  }
  const hour = date === today ? new Date().getHours() : 12
  const showDailyClose = shouldShowDailyClose(
    date === today ? hour : Math.max(hour, settings.eveningGate.fromHour),
    completeness.closed,
    settings.eveningGate,
  )
  const habitsDue = filterHabitsForDate(settings.activeHabits, date, settings.habitSchedules)

  const allRoutineItems = habitsDue
    .map(id => DAILY_HABITS.find(h => h.id === id))
    .filter((h): h is HabitDef => h !== undefined)
    .map(h => ({
      key: h.id,
      label: h.label.replace(/^\d+(?:[.,]\d+)?\s*(?:Min\.?|Minuten|s)\s+/i, '').trim() || h.label,
      icon: h.icon,
      minutes: energy === 'low' ? 2 : (h.minutes ?? 11),
      done: isHabitKey(h.id)
        ? isHabitComplete(entry, h.id, defaultHabitKind(h.id, habitGoals))
        : Boolean(entry[h.id as keyof DashboardEntry]),
    }))

  const dailyProgress = assessDailyProgress({
    entry,
    activeHabits: habitsDue,
    habitDone: Object.fromEntries(allRoutineItems.map(item => [item.key, item.done])),
    hour,
  })
  const eveningCount = eveningRemaining(entry.eveningGate?.done)
  const eveningComplete = Boolean(entry.eveningGate?.completedAt || completeness.closed)
  const ownedHabitKeys = [
    ...ritualOwnedHabitKeys({
      enabled: ritualEnabled,
      skipped: ritualSkipped,
      steps: ritualSteps,
      doneSteps: ritualDoneSteps,
    }),
    ...eveningOwnedHabitKeys({
      enabled: Boolean(settings.eveningGate.enabled && showDailyClose),
      completed: eveningComplete,
      doneSteps: entry.eveningGate?.done,
    }),
  ]
  const adaptive = settings.adaptive ?? defaultAdaptiveLifeConfig()
  const nowDedupe = applyNowDedupePolicy({
    surface: adaptive.surfaces.now,
    gateOwnedKeys: ownedHabitKeys,
    gateOwnedEntities: [
      ...(ritualEnabled && !ritualSkipped && ritualSteps.includes('energy') ? ['energy' as const] : []),
      ...(ritualEnabled && !ritualSkipped && ritualSteps.includes('headRecovery') ? ['mood' as const, 'sleep' as const] : []),
      ...(ritualEnabled && !ritualSkipped && ritualSteps.includes('weight') ? ['weight' as const] : []),
    ],
    habitKeys: allRoutineItems.map(item => item.key),
  })
  const excludeHabitKeys = [...new Set([...ownedHabitKeys, ...nowDedupe.excludeHabitKeys])]
  const ritualCount = ritualRemaining({ steps: ritualSteps, doneSteps: ritualDoneSteps })
  const nowItems = selectNowItems({
    anchors,
    anchorsDone,
    anchorMinutes,
    habits: allRoutineItems.map(item => ({
      key: item.key,
      label: item.label,
      done: item.done,
      minutes: item.minutes,
    })),
    energy,
    hour,
    excludeHabitKeys,
  })
  const overviewItems = selectOverviewItems({
    anchors,
    anchorsDone,
    anchorMinutes,
    habits: allRoutineItems.map(item => ({
      key: item.key,
      label: item.label,
      done: item.done,
      minutes: item.minutes,
    })),
    excludeHabitKeys,
  })
  const laterItem = overviewItems.find(item => {
    if (item.done || nowItems.some(now => now.id === item.id)) return false
    if (ownedHabitKeys.includes(item.habitKey ?? '')) return false
    if (item.kind === 'habit' && item.habitKey && !isHabitRelevantNow(item.habitKey, hour)) return false
    return true
  })
  const laterChip = laterItem ? nowChipLabel(laterItem) : undefined
  const overviewGroups: Array<{ slot: DaySlot; title: string; items: NowItem[] }> = [
    { slot: 'morning', title: 'Morgen', items: [] },
    { slot: 'day', title: 'Tag', items: [] },
    { slot: 'evening', title: 'Abend', items: [] },
  ]
  for (const item of overviewItems) {
    const group = overviewGroups.find(entry => entry.slot === overviewSlot(item))
    group?.items.push(item)
  }
  const todayWeight = selectTodayWeight({
    date,
    entry,
    measurements: loadBodyMeasurements(),
  })
  const toggleFlowItem = (item: NowItem) => {
    if (item.kind === 'anchor' && item.index != null) onToggleAnchor(item.index)
    if (item.kind === 'habit' && item.habitKey && isHabitKey(item.habitKey)) {
      onUpdate({ [item.habitKey]: !item.done } as Partial<DashboardEntry>)
    }
  }

  const openFlowItem = (item: NowItem) => {
    onOpenFocus(
      item.title,
      item.kind === 'anchor' ? item.index : undefined,
      item.kind === 'habit' && item.habitKey ? item.habitKey as RoutineKey : undefined,
      item.minutes,
    )
  }

  return (
    <div className="view-stack heute-page">
      <header className="heute-head">
        <div className="heute-head__top">
          <span className="heute-head__date">{formatLongDate(date)}</span>
          <button
            type="button"
            className={overviewOpen ? 'heute-overview-toggle is-open' : 'heute-overview-toggle'}
            aria-expanded={overviewOpen}
            onClick={() => setOverviewOpen(open => !open)}
          >
            <LayoutGrid size={15} />
            {overviewOpen ? 'Schließen' : 'Tagesübersicht'}
          </button>
        </div>
        <h2>Now.</h2>
        <p className="heute-head__context">
          {overviewOpen
            ? 'Dein Tageskern auf einen Blick.'
            : ritualEnabled && !ritualSkipped && ritualCount.remaining > 0
              ? 'Morning Gate ist bereit.'
              : showDailyClose && !eveningComplete && eveningCount.remaining > 0
                ? 'Evening Gate ist bereit.'
                : dailyProgress.meaning}
        </p>
        {!overviewOpen && (
          <>
            <div className="heute-head__stats">
              <div>
                <strong>{dailyProgress.total > 0 ? `${dailyProgress.percent}%` : 'Frei'}</strong>
                <span>Tageskern</span>
              </div>
              {todayWeight && (
                <div>
                  <strong>{todayWeight.value.toFixed(1).replace('.', ',')} kg</strong>
                  <span>Gewicht</span>
                </div>
              )}
            </div>
            <div
              className="heute-head__bar"
              role="progressbar"
              aria-label="Tagesfortschritt"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={dailyProgress.percent}
              aria-valuetext={dailyProgress.total > 0
                ? `${dailyProgress.percent} Prozent des Tageskerns erledigt`
                : 'Keine regulären Tagesaufgaben'}
            >
              <span style={{ width: `${dailyProgress.percent}%` }} />
            </div>
          </>
        )}
      </header>

      {!overviewOpen && runHint && !(ritualEnabled && !ritualSkipped && ritualCount.remaining > 0) && (
        <section className="card" aria-labelledby="run-now">
          <h3 id="run-now">Generational Run</h3>
          <p>{runHint.reason}</p>
          <button type="button" className="primary-button" onClick={runHint.onOpen}>Im Run öffnen</button>
        </section>
      )}

      {ritualLock === 'todos' && energy && (
        <section className="card morning-todos-card">
          <SectionTitle eyebrow="Morgen-Ritual" title="Was heute zählt" />
          <p className="policy-note">Das sind deine Anker. Danach kommt Workout.</p>
          {anchors.length === 0 ? (
            <EmptyState title="Noch keine Todos" text="Lege ein bis drei Anker fest, oder geh weiter zum Workout." />
          ) : (
            <ul className="morning-gate__meds">
              {anchors.map((task, index) => (
                <li key={`${task}-${index}`}>
                  <div className={anchorsDone[index] ? 'morning-gate__med is-taken' : 'morning-gate__med'}>
                    <span className="morning-gate__check">{anchorsDone[index] ? <Check size={16} /> : <span />}</span>
                    <span><strong>{task}</strong></span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="primary-button morning-gate__cta" onClick={onContinueRitualTodos}>
            <Check size={17} />
            Gesehen · Workout
          </button>
        </section>
      )}

      {ritualLock !== 'todos' && !overviewOpen && (
        <section className="heute-now">
          {ritualEnabled && !ritualSkipped && ritualCount.remaining > 0 && (
            <button type="button" className="heute-routine-card" onClick={onReopenMorningGate}>
              <span className="eyebrow">Morning Gate</span>
              <strong>{ritualCount.remaining} {ritualCount.remaining === 1 ? 'Schritt' : 'Schritte'} offen</strong>
              <span>Fortsetzen</span>
            </button>
          )}
          {showDailyClose && !eveningComplete && eveningCount.remaining > 0 && onOpenEveningGate && (
            <button type="button" className="heute-routine-card is-night" onClick={onOpenEveningGate}>
              <span className="eyebrow">Evening Gate</span>
              <strong>{eveningCount.remaining} {eveningCount.remaining === 1 ? 'Schritt' : 'Schritte'} offen</strong>
              <span>{entry.eveningGate?.startedAt ? 'Fortsetzen' : 'Starten'}</span>
            </button>
          )}
          {nowItems.length === 0 && !(ritualEnabled && !ritualSkipped && ritualCount.remaining > 0) && !(showDailyClose && !eveningComplete && eveningCount.remaining > 0) ? (
            <p className="heute-empty">Alles klar. Dein Tageskern ist frei.</p>
          ) : nowItems.length > 0 ? (
            <div className="heute-now__list">
              {nowItems.slice(0, 3).map(item => {
                const chip = nowChipLabel(item)
                return (
                  <div key={item.id} className="heute-pill">
                    <button
                      type="button"
                      className="heute-pill__copy"
                      onClick={() => openFlowItem(item)}
                    >
                      {chip && <em>{chip}</em>}
                      <strong>{item.title}</strong>
                      {item.minutes ? <span>{item.minutes} minuten</span> : null}
                    </button>
                    <button
                      type="button"
                      className="heute-pill__check"
                      onClick={() => toggleFlowItem(item)}
                      aria-label={`${item.title} erledigen`}
                    >
                      <Circle size={20} />
                    </button>
                  </div>
                )
              })}
            </div>
          ) : null}
          {laterItem && !ownedHabitKeys.includes(laterItem.habitKey ?? '') && (
            <div className="heute-next">
              <span className="eyebrow">Als nächstes</span>
              <button type="button" className="heute-next__row" onClick={() => openFlowItem(laterItem)}>
                <span>
                  {laterChip && <em>{laterChip}</em>}
                  <strong>
                    {laterItem.minutes ? `${laterItem.minutes} Minuten ${laterItem.title}` : laterItem.title}
                  </strong>
                </span>
                <ChevronRight size={18} />
              </button>
            </div>
          )}
          {onOpenRoutineMode && (
            <button type="button" className="heute-routine" onClick={onOpenRoutineMode}>
              <Sun size={16} />
              Routine Mode
            </button>
          )}
        </section>
      )}

      {ritualLock !== 'todos' && overviewOpen && (
        <div className="heute-overview">
          <div className="heute-range" ref={rangeRef}>
            <button
              type="button"
              className="heute-range__btn"
              aria-expanded={rangeOpen}
              onClick={() => setRangeOpen(open => !open)}
            >
              {overviewRange === 'today' ? 'Heute' : overviewRange === 'week' ? 'Woche' : 'Monat'}
              <ChevronDown size={15} />
            </button>
            {rangeOpen && (
              <div className="heute-range__menu" role="listbox" aria-label="Zeitraum">
                {(['today', 'week', 'month'] as const).map(range => (
                  <button
                    key={range}
                    type="button"
                    role="option"
                    aria-selected={overviewRange === range}
                    onClick={() => {
                      setOverviewRange(range)
                      setRangeOpen(false)
                    }}
                  >
                    {range === 'today' ? 'Heute' : range === 'week' ? 'Woche' : 'Monat'}
                  </button>
                ))}
              </div>
            )}
          </div>

          {overviewRange === 'today' && overviewGroups.map(group => (
            group.items.length === 0 ? null : (
              <section key={group.slot} className="heute-slot">
                <span className="eyebrow">{group.title}</span>
                <div className="heute-checks">
                  {group.items.map(item => (
                    <div key={item.id} className={item.done ? 'heute-check is-done' : 'heute-check'}>
                      <button
                        type="button"
                        className="heute-check__box"
                        onClick={() => toggleFlowItem(item)}
                        aria-label={`${item.title} ${item.done ? 'als offen markieren' : 'erledigen'}`}
                        aria-pressed={item.done}
                      >
                        {item.done ? <Check size={12} /> : <span />}
                      </button>
                      <button type="button" className="heute-check__copy" onClick={() => openFlowItem(item)}>
                        <strong>{item.title}</strong>
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )
          ))}

          {overviewRange === 'week' && (
            <section className="heute-slot">
              <span className="eyebrow">Woche</span>
              <ul className="overview-week">
                {weekDateKeys(date).map(day => {
                  const dayEntry = entries.find(item => item.date === day)
                  const dayAnchors = dayEntry?.anchors ?? []
                  const dayDone = dayEntry?.anchorsDone ?? []
                  return (
                    <li key={day}>
                      <button type="button" className="overview-week__row" onClick={() => onDateChange(day)}>
                        <strong>{new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric' }).format(new Date(`${day}T12:00:00`))}</strong>
                        <span>
                          {dayAnchors.length === 0
                            ? 'Keine Anker'
                            : `${dayDone.filter(Boolean).length}/${dayAnchors.length} Anker`}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          {overviewRange === 'month' && (
            <section className="heute-slot">
              <span className="eyebrow">Monat</span>
              <div className="month-grid month-grid--compact">
                {buildMonthGrid({
                  year: new Date(`${date}T12:00:00`).getFullYear(),
                  monthIndex: new Date(`${date}T12:00:00`).getMonth(),
                  today,
                  selected: date,
                  entryDates: new Set(entries.map(item => item.date)),
                  scoresByDate: Object.fromEntries(entries.map(item => [item.date, item.dailyScore])),
                }).map(cell => (
                  <button
                    key={cell.date}
                    type="button"
                    className={[
                      'month-cell',
                      cell.inMonth ? '' : 'is-outside',
                      cell.isToday ? 'is-today' : '',
                      cell.isSelected ? 'is-selected' : '',
                      cell.hasEntry ? 'has-entry' : '',
                    ].filter(Boolean).join(' ')}
                    onClick={() => onDateChange(cell.date)}
                  >
                    {Number(cell.date.slice(-2))}
                  </button>
                ))}
              </div>
            </section>
          )}

          <button
            type="button"
            className={protocolOpen ? 'heute-protocol is-open' : 'heute-protocol'}
            onClick={() => setProtocolOpen(open => !open)}
            aria-expanded={protocolOpen}
          >
            Protokoll
            <ChevronDown size={16} />
          </button>
          {protocolOpen && dayEvents.length === 0 && (
            <p className="heute-empty">Noch keine Ereignisse für diesen Tag.</p>
          )}
          {protocolOpen && dayEvents.length > 0 && (
            <>
              <ul className="daily-timeline">
                {(timelineOpen ? dayEvents : dayEvents.slice(0, 3)).map(event => {
                  const undoEntry = onUndoDailyEvent != null && canUndoEntryPatch(event, dailyEvents)
                  const undoRitual = onUndoRitualEvent != null && canUndoRitualStep(event, dailyEvents)
                  return (
                    <li key={event.id} className="daily-timeline__row">
                      <div className="daily-timeline__copy">
                        <strong>{summarizeDailyEvent(event)}</strong>
                        <span>
                          {formatEventTime(event.occurredAt)}
                          {' · '}
                          {sourceLabel(event.source)}
                          {event.type === 'entry_patch' && event.undoOf ? ' · rückgängig' : ''}
                          {event.type === 'ritual_step' && event.status === 'reopened' ? ' · wieder geöffnet' : ''}
                        </span>
                      </div>
                      {(undoEntry || undoRitual) && (
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => {
                            if (undoEntry && canUndoEntryPatch(event, dailyEvents)) onUndoDailyEvent(event)
                            else if (undoRitual && canUndoRitualStep(event, dailyEvents)) onUndoRitualEvent(event)
                          }}
                        >
                          <RotateCcw size={14} />
                          Undo
                        </button>
                      )}
                    </li>
                  )
                })}
              </ul>
              {dayEvents.length > 3 && (
                <button
                  type="button"
                  className="card-link"
                  onClick={() => setTimelineOpen(open => !open)}
                >
                  {timelineOpen ? 'Weniger zeigen' : `Alle ${dayEvents.length} Einträge`}
                  <ChevronRight size={16} />
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
