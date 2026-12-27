import { useMemo } from 'react'
import { createDefaultEntry } from '../types/DashboardEntry'
import type { HabitKey } from '../types/DashboardEntry'
import { getDayPolicy } from '../lib/dayPolicy'
import { assessCapacity, parsePlanningTime, suggestCapacityMoves } from '../lib/timeCapacity'
import type { CapacityMove } from '../lib/timeCapacity'
import { deriveLaborOverview, deriveLaborStats } from '../lib/laborLive'
import { surfaceOpensMorningGate } from '../lib/deviceRole'
import { calculateScore, calculateStreakForHabit } from '../lib/score'
import { filterHabitsForDate } from '../lib/habitSchedule'
import {
  FULLSCREEN_STEP_IDS,
  essentialsPhaseOpen,
  markRitualStepDone,
  markRitualStepSkipped,
  morningRitualPhase,
  nextMorningRitualStep,
  ritualSequence,
} from '../lib/morningGate'
import type { MorningRitualProgress, MorningRitualStepId } from '../lib/morningGate'
import { LIFE_AREAS } from '../lib/lifeos/areas'
import { emitAdaptiveEvent } from '../lib/adaptive-core/events/store'
import { completedRitualSteps, isHeadRecoveryDone, morningGateDailyKeys } from '../lib/dailyFlow'
import { loadBodyMeasurements, selectTodayWeight } from '../lib/bodyMeasurement'
import { appendDailyEvent, createRitualStepEvent } from '../lib/dailyEvents'
import { dateKey, clampNumber } from '../lib/appDates'
import type { DashboardPlusState, DashboardPlusTask } from '../lib/lab/types'
import { isMedicationTakenToday } from '../lib/lab/state'
import { normalizeAnchorMinutes } from '../lib/focusSession'
import { STREAK_HABIT_KEYS } from '../lib/habitDefs'
import { storageStatusLabel } from './shared'
import type { AppState } from './useAppState'

export function useAppDerived(app: AppState) {
  const {
    entries, syncStatus, isOnline, role, view, selectedDate, focusOverviewOpen, settings,
    dashboardPlus, setDashboardPlus, deviceSyncCreds, splashPhase, gatePreview, setGatePreview,
    previewIndex, setPreviewIndex, gateBypass, setGateBypass, gateSkipped, gateFinale, setGateFinale,
    reviewStep, setReviewStep, bodyMeasurementTick, ritualProgress, setRitualProgress, lifeOs,
  } = app

  const today = dateKey(new Date())
  const nowHour = new Date().getHours()
  const entry = useMemo(
    () => entries.find(item => item.date === selectedDate) ?? createDefaultEntry(selectedDate),
    [entries, selectedDate],
  )

  const scoreGoals = useMemo(
    () => ({ proteinGoal: settings.proteinGoal, activeHabits: settings.activeHabits }),
    [settings.proteinGoal, settings.activeHabits],
  )
  const score = clampNumber(calculateScore(entry, scoreGoals), 0, 100)
  const anchors = entry.anchors ?? []
  const anchorsDone = entry.anchorsDone ?? []
  const anchorMinutes = normalizeAnchorMinutes(entry.anchorMinutes, anchors.length, settings.focusMinutes)
  const completedAnchors = anchors.filter((_, index) => Boolean(anchorsDone[index])).length
  const capacityTasksForDate = (date: string, planner: DashboardPlusState) => {
    const day = date === selectedDate ? entry : entries.find(item => item.date === date)
    return [
      ...(day?.anchors ?? []).map((title, index) => ({ id: 'anchor:' + date + ':' + index, title, source: 'anchor' as const, done: day?.anchorsDone?.[index], plannedMinutes: day?.anchorMinutes?.[index] ?? settings.focusMinutes })),
      ...planner.focusTodos.map(task => ({ ...task, source: 'focus' as const })),
      ...planner.boards.flatMap(board => board.tasks.map(task => ({ ...task, source: 'board' as const }))),
    ]
  }
  const capacityForDate = (date: string, planner = dashboardPlus) => {
    const tasks = capacityTasksForDate(date, planner)
    const grossMinutes = settings.dailyCapacityMinutes ?? 360
    const assessment = assessCapacity({ date, today, grossMinutes, tasks })
    return {
      ...assessment,
      ...suggestCapacityMoves({
        date, today, assessment, tasks,
        assessDay: next => assessCapacity({ date: next, today, grossMinutes, tasks: capacityTasksForDate(next, planner) }),
      }),
    }
  }
  const selectedCapacity = capacityForDate(selectedDate)
  const todayCapacity = selectedDate === today ? selectedCapacity : capacityForDate(today)
  const applyCapacityMove = (move: CapacityMove) => {
    setDashboardPlus(current => {
      const available = capacityForDate(move.from, current).moves.some(candidate =>
        candidate.id === move.id && candidate.source === move.source && candidate.date === move.date
          && candidate.title === move.title && candidate.minutes === move.minutes,
      )
      if (!available) return current
      let moved = false
      const update = (task: DashboardPlusTask) => {
        if (moved || task.id !== move.id || task.title !== move.title || task.done || task.priority === 'p1') return task
        const timing = parsePlanningTime(task.time, today)
        if (timing.date !== move.from || timing.start !== undefined) return task
        moved = true
        return { ...task, time: move.date }
      }
      return move.source === 'focus'
        ? { ...current, focusTodos: current.focusTodos.map(update) }
        : { ...current, boards: current.boards.map(board => {
          if (moved) return board
          const tasks = board.tasks.map(update)
          return moved ? { ...board, tasks } : board
        }) }
    })
  }
  const habitsDueToday = useMemo(
    () => filterHabitsForDate(settings.activeHabits, selectedDate, settings.habitSchedules),
    [settings.activeHabits, settings.habitSchedules, selectedDate],
  )
  const dayPolicy = useMemo(
    () => getDayPolicy({
      energy: entry.energyLevel,
      activeHabits: habitsDueToday,
      baseFocusMinutes: settings.focusMinutes,
      hour: selectedDate === today ? nowHour : 12,
    }),
    [entry.energyLevel, habitsDueToday, settings.focusMinutes, selectedDate, today, nowHour],
  )

  const morningGateMeds = useMemo(
    () => dashboardPlus.medications.map(item => ({
      id: item.id,
      name: item.name,
      dosage: item.dosage,
      time: item.time,
      taken: isMedicationTakenToday(item, today),
    })),
    [dashboardPlus.medications, today],
  )

  const ritualSteps = useMemo(
    () => ritualSequence(settings.morningRitual),
    [settings.morningRitual],
  )
  const ritualNext = useMemo(
    () => nextMorningRitualStep({
      enabled: settings.morningGateEnabled,
      skipped: gateSkipped,
      preview: false,
      progress: ritualProgress,
      medications: morningGateMeds,
      proteinShake: Boolean(entry.proteinShake),
      gratitudeDone: Boolean(entry.gratitudeDone),
      energySet: Boolean(entry.energyLevel),
      headRecoveryDone: isHeadRecoveryDone(entry),
      weightSet: selectTodayWeight({
        date: today,
        entry,
        measurements: loadBodyMeasurements(),
      }) != null,
      pushupsDone: Boolean(entry.pushupsDone),
      coldShowerDone: Boolean(entry.coldShower),
      winnerModeDone: Boolean(entry.winnerModeDone),
      essentialsOpen: essentialsPhaseOpen({
        progress: ritualProgress,
        pendingMedicationIds: morningGateMeds.filter(item => !item.taken).map(item => item.id),
        supplementIds: dashboardPlus.supplements.map(item => item.id),
        pendingDailyIds: [
          ...morningGateDailyKeys({ habitKeys: habitsDueToday, ritualSteps }).filter(key => !entry[key as HabitKey]),
          ...(ritualSteps.includes('todos')
            ? []
            : anchors.flatMap((_, index) => anchorsDone[index] ? [] : [`anchor:${index}`])),
        ],
        proteinShake: Boolean(entry.proteinShake),
      }),
      config: settings.morningRitual,
    }),
    [
      settings.morningGateEnabled,
      settings.morningRitual,
      gateSkipped,
      ritualProgress,
      morningGateMeds,
      dashboardPlus.supplements,
      habitsDueToday,
      anchors,
      anchorsDone,
      entry,
      today,
      bodyMeasurementTick,
      ritualSteps,
    ],
  )

  const ritualStep = gatePreview
    ? ritualSteps[Math.min(previewIndex, Math.max(0, ritualSteps.length - 1))]
    : reviewStep && ritualSteps.includes(reviewStep)
      ? reviewStep
      : ritualNext
  const settledSteps = [...completedRitualSteps({ progress: ritualProgress, entry, config: settings.morningRitual }), ...ritualProgress.skipped]
  const resumeMorning = () => {
    setGateBypass(false)
    const nextIndex = ritualSteps.findIndex(id => !settledSteps.includes(id))
    if (nextIndex < 0) {
      setGatePreview(false)
      setGateFinale(true)
      return
    }
    setPreviewIndex(nextIndex)
    setGatePreview(true)
  }
  const ritualPhase = ritualNext ? morningRitualPhase(ritualNext) : null
  const showMorningGate = splashPhase === 'done'
    && !gateBypass
    && (gateFinale || Boolean(ritualStep))
    && (gatePreview || gateFinale || (surfaceOpensMorningGate(role) && (ritualStep ? FULLSCREEN_STEP_IDS.includes(ritualStep) : false)))
  const ritualHeuteLock = !gatePreview && !gateBypass && !showMorningGate && splashPhase === 'done' && (ritualPhase === 'heute')
    ? ritualNext
    : null
  const focusHomeVisible = view === 'today' && selectedDate === today && !focusOverviewOpen && ritualHeuteLock !== 'todos'

  const settleMorningStep = (
    progress: MorningRitualProgress,
    id: MorningRitualStepId,
    mode: 'done' | 'skipped',
    overrides?: {
      headRecoveryDone?: boolean
      gratitudeDone?: boolean
      coldShowerDone?: boolean
      winnerModeDone?: boolean
      energySet?: boolean
      pushupsDone?: boolean
    },
  ) => {
    let next = progress
    setRitualProgress(current => {
      const sameDay = current.date === progress.date
      const done = [...new Set([...(sameDay ? current.done : []), ...progress.done])]
      const skipped = [...new Set([...(sameDay ? current.skipped : []), ...progress.skipped])].filter(step => !done.includes(step))
      const base = sameDay
        ? { ...current, ...progress, done, skipped }
        : progress
      next = mode === 'done' ? markRitualStepDone(base, id) : markRitualStepSkipped(base, id)
      return next
    })
    setReviewStep(null)
    appendDailyEvent(createRitualStepEvent({
      date: today,
      stepId: id,
      status: mode === 'done' ? 'completed' : 'skipped',
    }))
    if (id === 'energy') {
      emitAdaptiveEvent('routine_step.completed', { entityId: 'energy', surface: 'morning_gate', date: today })
    }
    if (gatePreview) {
      if (previewIndex >= ritualSteps.length - 1) {
        setGatePreview(false)
        setGateFinale(true)
        return
      }
      setPreviewIndex(value => value + 1)
      return
    }
    const upcoming = nextMorningRitualStep({
      enabled: settings.morningGateEnabled,
      skipped: gateSkipped,
      preview: false,
      progress: next,
      medications: morningGateMeds,
      proteinShake: Boolean(entry.proteinShake) || next.shakeStatus === 'taken',
      gratitudeDone: overrides?.gratitudeDone ?? Boolean(entry.gratitudeDone),
      energySet: overrides?.energySet ?? Boolean(entry.energyLevel),
      headRecoveryDone: overrides?.headRecoveryDone ?? isHeadRecoveryDone(entry),
      pushupsDone: overrides?.pushupsDone ?? Boolean(entry.pushupsDone),
      coldShowerDone: overrides?.coldShowerDone ?? Boolean(entry.coldShower),
      winnerModeDone: overrides?.winnerModeDone ?? Boolean(entry.winnerModeDone),
      essentialsOpen: essentialsPhaseOpen({
        progress: next,
        pendingMedicationIds: morningGateMeds.filter(item => !item.taken).map(item => item.id),
        supplementIds: dashboardPlus.supplements.map(item => item.id),
        pendingDailyIds: morningGateDailyKeys({ habitKeys: habitsDueToday, ritualSteps })
          .filter(key => !entry[key as HabitKey]),
        proteinShake: Boolean(entry.proteinShake) || next.shakeStatus === 'taken',
      }),
      config: settings.morningRitual,
    })
    if (!upcoming || !FULLSCREEN_STEP_IDS.includes(upcoming)) setGateFinale(true)
  }

  const syncMorningEssentials = (
    progress: MorningRitualProgress,
    extra?: { takenMedIds?: string[]; shakeTaken?: boolean; doneDailyIds?: string[] },
  ) => {
    const takenMeds = new Set([
      ...dashboardPlus.medications.filter(item => isMedicationTakenToday(item, today)).map(item => item.id),
      ...(extra?.takenMedIds ?? []),
    ])
    const shakeTaken = extra?.shakeTaken ?? (Boolean(entry.proteinShake) || progress.shakeStatus === 'taken')
    const doneDailies = new Set<string>([
      ...morningGateDailyKeys({ habitKeys: habitsDueToday, ritualSteps }).filter(key => Boolean(entry[key as HabitKey])),
      ...anchors.flatMap((_, index) => anchorsDone[index] ? [`anchor:${index}`] : []),
      ...progress.dailiesConfirmed,
      ...(extra?.doneDailyIds ?? []),
    ])
    const pendingMeds = dashboardPlus.medications
      .map(item => item.id)
      .filter(id => !takenMeds.has(id) && !progress.medsSkipped.includes(id))
    const dailyIds = [
      ...morningGateDailyKeys({ habitKeys: habitsDueToday, ritualSteps }),
      ...(ritualSteps.includes('todos') ? [] : anchors.map((_, index) => `anchor:${index}`)),
    ].filter(id => !doneDailies.has(id) && !progress.dailiesSkipped.includes(id))
    const open = essentialsPhaseOpen({
      progress,
      pendingMedicationIds: pendingMeds,
      supplementIds: dashboardPlus.supplements.map(item => item.id),
      pendingDailyIds: dailyIds,
      proteinShake: shakeTaken,
    })
    if (open) {
      setRitualProgress(progress)
      return
    }
    const skippedSomething = progress.medsSkipped.length > 0
      || progress.supplementsSkipped.length > 0
      || progress.dailiesSkipped.length > 0
      || progress.shakeStatus === 'later'
      || progress.shakeStatus === 'skipped'
      || !shakeTaken
    settleMorningStep(progress, 'medsShake', skippedSomething ? 'skipped' : 'done')
  }

  const streakByKey = useMemo(() => {
    const map: Record<string, number> = {}
    for (const key of STREAK_HABIT_KEYS) {
      map[key] = calculateStreakForHabit(entries, key, today)
    }
    return map
  }, [entries, today])

  const laborOpenBoards = useMemo(
    () => dashboardPlus.boards.filter(board => board.tasks.some(task => !task.done)).length,
    [dashboardPlus.boards],
  )

  const laborLive = useMemo(
    () => deriveLaborOverview({
      entries,
      today,
      activeHabits: filterHabitsForDate(settings.activeHabits, today, settings.habitSchedules),
      openBoardCount: laborOpenBoards,
      goals: scoreGoals,
      syncLabel: storageStatusLabel(syncStatus, isOnline, Boolean(deviceSyncCreds)),
      syncTime: '',
    }),
    [entries, today, settings.activeHabits, settings.habitSchedules, laborOpenBoards, scoreGoals, syncStatus, isOnline, deviceSyncCreds],
  )

  const laborStats = useMemo(
    () => deriveLaborStats({ entries, today, goals: scoreGoals }),
    [entries, today, scoreGoals],
  )

  const areaGlance = useMemo(
    () => LIFE_AREAS.map(area => ({
      key: area.key,
      name: area.name,
      count: lifeOs.state.knowledge.filter(item => item.lifeArea === area.key).length
        + dashboardPlus.goals.filter(item => item.lifeArea === area.key).length
        + dashboardPlus.boards.filter(item => item.lifeArea === area.key).length,
    })),
    [lifeOs.state.knowledge, dashboardPlus.goals, dashboardPlus.boards],
  )

  return {
    today, entry, scoreGoals, score, anchors, anchorsDone, anchorMinutes, completedAnchors,
    selectedCapacity, todayCapacity, applyCapacityMove, habitsDueToday, dayPolicy, ritualSteps,
    ritualStep, settledSteps, resumeMorning, showMorningGate, ritualHeuteLock, focusHomeVisible,
    settleMorningStep, syncMorningEssentials, streakByKey, laborLive, laborStats, areaGlance,
  }
}

export type AppDerived = ReturnType<typeof useAppDerived>
