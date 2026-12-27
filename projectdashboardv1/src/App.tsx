import { useEffect, useRef, useMemo, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import {
  AlertCircle,
  Bell,
  BookOpen,
  Printer,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Circle,
  Cloud,
  Compass,
  CreditCard,
  Database,
  Eye,
  EyeOff,
  FolderOpen,
  Home,
  LayoutGrid,
  Moon,
  MoreHorizontal,
  Plus,
  Receipt,
  RotateCcw,
  Rows3,
  Search,
  Settings,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  User,
  Utensils,
  X,
  Blocks,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEntries } from './hooks/useEntries'
import { SwipeableRow } from './components/SwipeableRow'
import { ContextMenu } from './components/ContextMenu'
import type { ContextMenuItem } from './components/ContextMenu'
import { createDefaultEntry } from './types/DashboardEntry'
import type { DashboardEntry, HabitKey } from './types/DashboardEntry'
import { getDayPolicy } from './lib/dayPolicy'
import { assessCapacity, parsePlanningTime, suggestCapacityMoves } from './lib/timeCapacity'
import type { CapacityAssessment, CapacityMove } from './lib/timeCapacity'
import { CapacityPanel } from './components/CapacityPanel'
import { deriveLaborOverview, deriveLaborStats, smartLaborHints } from './lib/laborLive'
import { searchLabor } from './lib/laborSearch'
import {
  hashFromView,
  hashPathOnly,
  isProgressHubView,
  labDataSectionFromHash,
  navigateHash,
  navigateHashWithId,
  navigateLabDataSection,
  studiosSectionFromHash,
  takeAppActionFromLocation,
  viewFromHash,
  entityIdFromHash,
  buildActionUrl,
  SHORTCUT_RECIPES,
  VIEW_LABELS,
} from './lib/routing'
import type { AppAction, AppView, LabDataSection, StudiosSection } from './lib/routing'
import {
  PHONE_MAX_WIDTH_PX,
  readDeviceRole,
  resolveLaunchView,
  surfaceOpensMorningGate,
  surfacesByPlacement,
  viewForSurface,
} from './lib/deviceRole'
import type { DeviceRole, DeviceSurface } from './lib/deviceRole'
import { contextLineForSection } from './lib/labDataNav'
import type { LabDataQuickAction } from './lib/labDataNav'
import { shareOrDownloadIcs } from './lib/ics'
import { copyText } from './lib/share'
import { calculateScore, calculateStreakForHabit } from './lib/score'
import { filterHabitsForDate, toggleScheduleDay, WEEKDAY_LABELS } from './lib/habitSchedule'
import { formatSleepHoursLabel, hoursBetweenTimes } from './lib/healthMetrics'
import {
  applyBackupExtras,
  exportBackupBundle,
  getLastBackupAt,
  importBackupFile,
  mergeEntriesByDate,
  saveAllEntries,
} from './lib/storage'
import {
  clearSyncCredentials,
  createDevicePairing,
  isDeviceSyncEnabled,
  joinDevicePairing,
  LIFE_OS_SYNC_EXTRAS_EVENT,
  loadSyncCredentials,
  remoteApplyGenerationNow,
  pushDeviceSync,
  refreshPairCode,
} from './lib/deviceSync'
import type { DeviceSyncCredentials } from './lib/deviceSync'
import {
  HARD_RELOAD_CONFIRM,
  browserHardReloadClient,
  executeHardReload,
  formatRunningVersion,
  hardReloadErrorText,
  selectRunningScriptName,
} from './lib/hardReload'
import { loadXP, recomputeXPFromEntries } from './lib/xp-store'
import { dueMedicationReminders, reminderStorageKey } from './lib/medReminders'
import {
  FULLSCREEN_STEP_IDS,
  MORNING_RITUAL_PROGRESS_KEY,
  commitmentFingerprint,
  createTimerState,
  essentialsPhaseOpen,
  gratitudeStatements,
  loadMorningGateSkip,
  loadMorningRitualProgress,
  markRitualStepDone,
  markRitualStepSkipped,
  medicationDoseOptions,
  morningRitualMeta,
  morningRitualPhase,
  moveRitualStep,
  nextMorningRitualStep,
  normalizeMorningRitualConfig,
  normalizeSelfcareItems,
  patchRitualProgress,
  personalGratitudeLines,
  reopenRitualStep,
  resolveCommitment,
  ritualSequence,
  saveMorningGateSkip,
  saveMorningRitualProgress,
  goalTravelPercent,
  checkinResolution,
} from './lib/morningGate'
import type { MorningRitualConfig, MorningRitualProgress, MorningRitualStepId } from './lib/morningGate'
import { useLifeOs } from './hooks/useLifeOs'
import { delayedPush } from './lib/delayedPush'
import {
  LIFE_OS_CHANGE_EVENT,
  applyConvertResult,
  buildDeterministicInsights,
  completeReview,
  convertCapture,
  createCapture,
  createConnectorInstance,
  createId,
  createReviewDraft,
  emitDomainEvent,
  hashSecret,
  interpretInsights,
  nowIso,
  periodForReviewType,
  relatedIds,
  refreshDecisionStatus,
  upsertRelation,
  groupByResolvedArea,
  lifeAreaTransitionEvents,
  matchesAreaFilter,
  resolveLifeArea,
} from './lib/lifeos'
import type {
  AreaFilter,
  CaptureTargetType,
  Decision,
  DomainEventType,
  Insight,
  KnowledgeItem,
  LifeAreaKey,
  Review,
  ReviewType,
} from './lib/lifeos'
import { applyConvertToDashboard } from './lib/lifeos/dashboardBridge'
import {
  applyDecisionBatch,
  batchFromPreview,
  decideCaptureInput,
  defaultRoutineMeals,
  previewFromBatch,
  recordDecisionAudits,
  rememberExecutedKeys,
  resolveDecisionFlags,
} from './lib/decision-engine'
import type { DecisionBatch } from './lib/decision-engine'
import { CaptureSheet } from './views/lifeos/CaptureSheet'
import { YoLauncher } from './views/lifeos/YoLauncher'
import { FocusHome } from './views/lifeos/FocusHome'
import { StudiosView } from './views/lifeos/StudiosView'
import { saveJoStyle } from './lib/jo-chat'
import { ChangePreviewSheet } from './components/ChangePreviewSheet'
import { localPriority } from './lib/generationalRun/logic'
import { GenerationalRunView } from './views/lifeos/GenerationalRunView'
import { CommandPalette } from './views/lifeos/CommandPalette'
import { DecisionView } from './views/lifeos/DecisionView'
import { GoalDetailView } from './views/lifeos/GoalDetailView'
import { InboxView } from './views/lifeos/InboxView'
import { InsightsView } from './views/lifeos/InsightsView'
import { IntegrationsView } from './views/lifeos/IntegrationsView'
import { KnowledgeView } from './views/lifeos/KnowledgeView'
import { applyPublishedKnowledge } from './lib/reels'
import { ProjectDetailView } from './views/lifeos/ProjectDetailView'
import { ReviewView } from './views/lifeos/ReviewView'
import { SignalsView } from './views/lifeos/SignalsView'
import { LIFE_AREAS } from './lib/lifeos/areas'
import { deleteLifeOsItem } from './lib/lifeos/deletions'
import { LifeAreaFilter, LifeAreaMark, LifeAreaSelect } from './views/lifeos/lifeosUi'
import { MorningGate } from './components/MorningGate'
import { EveningGate } from './components/EveningGate'
import { ProgressHubNav } from './components/ProgressHubNav'
import { LabDataMobileChrome } from './components/lab/LabDataMobileChrome'
import { RoutineModeSelector } from './components/RoutineModeSelector'
import { PrivateNotesSheet } from './components/PrivateNotesSheet'
import { defaultAdaptiveLifeConfig, labUiClassNames, readAdaptiveFromSettings } from './lib/adaptive-core'
import {
  commitSystemChange,
  tryOpenSystemChange,
  undoSystemChange,
} from './lib/adaptive-core/jo/system-change'
import type { JoChangeSession } from './lib/adaptive-core/jo/system-change'
import { tryAnswerKnowledgeQuery } from './lib/adaptive-core/jo/knowledge-query'
import type { KnowledgeQueryAnswer } from './lib/adaptive-core/jo/knowledge-query'
import { KnowledgeAnswerSheet } from './components/KnowledgeAnswerSheet'
import { emitAdaptiveEvent } from './lib/adaptive-core/events/store'
import {
  completedRitualSteps,
  entryHasMeal,
  isHeadRecoveryDone,
  morningGateDailyKeys,
  SHAKE_MEAL_ID,
  syncProteinShakeNutrition,
} from './lib/dailyFlow'
import {
  buildDailyWeightPoints,
  buildWeightDailyStat,
  formatKgDelta,
  loadBodyMeasurements,
  saveBodyMeasurements,
  selectTodayWeight,
  upsertManualDayWeight,
} from './lib/bodyMeasurement'
import { isHabitKey } from './lib/habitKinds'
import { appendJournal, formatNoteLine, mergeQuickNote, parseQuickNote } from './lib/inboundNote'
import {
  EVENING_CLOSE_CHECK_IDS,
  EVENING_CLOSE_CHECK_META,
  normalizeEveningGateConfig,
} from './lib/dayClose'
import type { EveningCloseCheckId } from './lib/dayClose'
import {
  LIFE_OS_DAILY_EVENTS_EVENT,
  appendDailyEvent,
  buildUndoPatch,
  canUndoEntryPatch,
  canUndoRitualStep,
  capturePreviousValues,
  createEntryPatchEvent,
  createRitualStepEvent,
  DAILY_EVENTS_KEY,
  loadDailyEvents,
} from './lib/dailyEvents'
import type { DailyEvent, DailyEventSource, EntryPatchEvent } from './lib/dailyEvents'
import { dateKey, clampNumber, greeting, formatLongDate, daysUntil, plural } from './lib/appDates'
import { loadSettings, SETTINGS_KEY, DASHBOARD_PLUS_SECTION_IDS, ACCENT_OPTIONS } from './lib/appSettings'
import type { AppSettings, RoutineKey, ThemePreference } from './lib/appSettings'
import type {
  DashboardPlusState,
  DashboardPlusTask,
  DashboardPlusLayout,
  DashboardPlusSection,
  DashboardPlusSupplement,
  DashboardPlusMedication,
  DashboardPlusGoal,
  DashboardPlusBoard,
  DashboardPlusShoppingItem,
  DashboardPlusList,
  DashboardPlusListItem,
  DashboardPlusBill,
  DashboardPlusListKind,
  DashboardPlusGoalTimeframe,
} from './lib/lab/types'
import {
  loadDashboardPlusState,
  isMedicationTakenToday,
  DASHBOARD_PLUS_KEY,
  createBillDraft,
  createDashboardPlusSeed,
  DASHBOARD_PLUS_TABS,
  deriveFinanceSummary,
  syncBoardCounts,
  parseBillDueDate,
  cycleBillStatus,
  billStatusLabel,
  resolveDashboardTaskArea,
  nextPriority,
  LIST_KIND_LABELS,
  supplementDaysRemaining,
  supplementAccent,
} from './lib/lab/state'
import { normalizeAnchorMinutes } from './lib/focusSession'
import type { FocusSession } from './lib/focusSession'
import { STREAK_HABIT_KEYS, DAILY_HABITS } from './lib/habitDefs'
import { parseQuickAdd } from './lib/quickAdd'
import { IconButton, SectionTitle, ProgressRing, PriorityBadge, ShoppingItemIcon } from './components/ui'
import { TodayView } from './views/TodayView'
import { PlanView } from './views/PlanView'
import { CheckinView } from './views/CheckinView'
import { ProgressView } from './views/ProgressView'
import { Workshop } from './components/Workshop'
import { TaskEditor, TaskDurationField } from './components/TaskEditor'
import { QuickAddModal } from './components/QuickAddModal'
import { FocusModal } from './components/FocusModal'
import { useModalBehavior } from './hooks/useModalBehavior'
import { RitualDurationFields } from './components/RitualDurationFields'
import './launch.css'


type View = AppView

type ToastState = {
  isXP?: boolean
  message: string
  actionLabel?: string
  onAction?: () => void
} | null
/** Stores the date of the last splash so the intro animation only plays on the first open of a day. */
const SPLASH_KEY = 'life-os-splash-day'
const QUICK_NOTE_KEY = 'life-os-quick-note'

function shouldBypassMorningGate(action: AppAction | null): boolean {
  return action?.kind === 'note'
    || action?.kind === 'log'
    || action?.kind === 'add-task'
    || action?.kind === 'focus'
    || action?.kind === 'capture'
    || action?.kind === 'yo'
}

const SURFACE_ICONS: Record<DeviceSurface, LucideIcon> = {
  tracking: Home,
  overview: LayoutGrid,
  knowledge: BookOpen,
  arrangement: Rows3,
  files: FolderOpen,
  settings: Settings,
  run: Compass,
}

function storageStatusLabel(syncStatus: string, isOnline: boolean, deviceSync = false): string {
  if (syncStatus === 'error') return deviceSync ? 'Sync fehlgeschlagen' : 'Speichern fehlgeschlagen'
  if (!isOnline || syncStatus === 'offline') return 'Offline · lokal'
  if (syncStatus === 'syncing') return deviceSync ? 'Synchronisiert …' : 'Speichert lokal …'
  if (syncStatus === 'synced') return deviceSync ? 'Geräte synchron' : 'Lokal gespeichert'
  return deviceSync ? 'Geräte-Sync an' : 'Lokal gespeichert'
}

function App() {
  const [workshopOpen, setWorkshopOpen] = useState(() => window.location.hash.startsWith('#werkstatt='))
  useEffect(() => {
    const openWorkshop = () => { if (window.location.hash.startsWith('#werkstatt=')) setWorkshopOpen(true) }
    window.addEventListener('hashchange', openWorkshop)
    return () => window.removeEventListener('hashchange', openWorkshop)
  }, [])

  const { entries, syncStatus, isOnline, saveEntry, reloadAll, syncNow } = useEntries()
  const [role, setRole] = useState<DeviceRole>(() => readDeviceRole())
  const [view, setView] = useState<View>(() => resolveLaunchView(readDeviceRole(), window.location.hash))
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date()))
  const [focusOverviewOpen, setFocusOverviewOpen] = useState(false)
  const [settings, setSettings] = useState<AppSettings>(loadSettings)
  const [dashboardPlus, setDashboardPlus] = useState<DashboardPlusState>(loadDashboardPlusState)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [taskEditor, setTaskEditor] = useState<{ index: number | null; value: string; minutes: number } | null>(null)
  const [quickAddOpen, setQuickAddOpen] = useState(false)
  const [focusSession, setFocusSession] = useState<FocusSession | null>(null)
  const [toast, setToast] = useState<ToastState>(null)
  const [deviceSyncCreds, setDeviceSyncCreds] = useState<DeviceSyncCredentials | null>(() => loadSyncCredentials())
  const actionBridgeRef = useRef<{
    applyAction: (action: AppAction) => void
  } | null>(null)
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => getLastBackupAt())
  const [splashPhase, setSplashPhase] = useState<'visible' | 'leaving' | 'done'>(() => {
    try {
      return localStorage.getItem(SPLASH_KEY) === dateKey(new Date()) ? 'done' : 'visible'
    } catch {
      return 'visible'
    }
  })
  const [gatePreview, setGatePreview] = useState(false)
  const [previewIndex, setPreviewIndex] = useState(0)
  const [gateBypass, setGateBypass] = useState(true)
  const [gateSkipped, setGateSkipped] = useState(() => loadMorningGateSkip(dateKey(new Date())))
  const [gateFinale, setGateFinale] = useState(false)
  const [reviewStep, setReviewStep] = useState<MorningRitualStepId | null>(null)
  const [bodyMeasurementTick, setBodyMeasurementTick] = useState(0)
  const [ritualProgress, setRitualProgress] = useState<MorningRitualProgress>(() => loadMorningRitualProgress(dateKey(new Date())))
  const [dailyEvents, setDailyEvents] = useState<DailyEvent[]>(() => loadDailyEvents())
  const lifeOs = useLifeOs()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [recentSearches, setRecentSearches] = useState<string[]>([])
  const [searchTask, setSearchTask] = useState<{ id: string } | null>(null)
  const [phoneMoreOpen, setPhoneMoreOpen] = useState(false)
  const [studiosSection, setStudiosSection] = useState<StudiosSection | undefined>(() => studiosSectionFromHash())
  const [captureOpen, setCaptureOpen] = useState(false)
  const [capturePreset, setCapturePreset] = useState('')
  const [captureTab, setCaptureTab] = useState<'capture' | 'ask'>('capture')
  const [captureClassifyAs, setCaptureClassifyAs] = useState<CaptureTargetType | undefined>(undefined)
  const [captureMode, setCaptureMode] = useState<'default' | 'shopping' | 'stock' | 'med-log' | 'goal' | 'finance' | 'list'>('default')
  const [labDataSection, setLabDataSection] = useState<LabDataSection>(() => labDataSectionFromHash())
  const [joChangeSession, setJoChangeSession] = useState<JoChangeSession>(null)
  const [joChangePhase, setJoChangePhase] = useState<'preview' | 'applied' | 'code' | 'error'>('preview')
  const [joKnowledgeAnswer, setJoKnowledgeAnswer] = useState<{ question: string; answer: KnowledgeQueryAnswer } | null>(null)
  const [lastAppliedHistoryId, setLastAppliedHistoryId] = useState<string | null>(null)
  const [adaptiveDevMode] = useState(() => {
    try {
      return localStorage.getItem('life-os-adaptive-dev') === '1'
        || new URLSearchParams(window.location.search).get('adaptiveDev') === '1'
    } catch {
      return false
    }
  })
  const [routineSelectorOpen, setRoutineSelectorOpen] = useState(false)
  const [eveningGateOpen, setEveningGateOpen] = useState(false)
  const [privateNotesOpen, setPrivateNotesOpen] = useState(false)
  const [privateNotePreset, setPrivateNotePreset] = useState('')
  const privateNoteSavedRef = useRef<(() => void) | null>(null)
  const lastCaptureBatchRef = useRef<DecisionBatch | null>(null)
  const [lifeOsEntityId, setLifeOsEntityId] = useState<string | undefined>(() => entityIdFromHash())
  const [reviewType, setReviewType] = useState<ReviewType>('weekly')
  const [reviewDraft, setReviewDraft] = useState<Review | null>(null)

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

  useEffect(() => {
    const consumeAction = () => {
      const action = takeAppActionFromLocation()
      if (!action) return
      if (shouldBypassMorningGate(action)) setGateBypass(true)
      window.setTimeout(() => actionBridgeRef.current?.applyAction(action), 0)
    }

    const onHash = () => {
      setView(viewFromHash())
      setLifeOsEntityId(entityIdFromHash())
      setLabDataSection(labDataSectionFromHash())
      setStudiosSection(studiosSectionFromHash())
      consumeAction()
    }

    window.addEventListener('hashchange', onHash)
    if (!window.location.hash || window.location.hash === '#' || window.location.hash === '#/') {
      // hashPathOnly treats an empty hash as #/heute, so navigateHash would skip the phone home.
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${hashFromView(view)}`)
    } else consumeAction()
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    const media = window.matchMedia(`(max-width: ${PHONE_MAX_WIDTH_PX}px)`)
    const apply = () => setRole(media.matches ? 'phone' : 'desktop')
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const upload = delayedPush(() => { void pushDeviceSync().catch(() => {}) }, 600)
    const onChange = (event: Event) => {
      const origin = event instanceof CustomEvent
        ? (event.detail as { origin?: string } | null)?.origin
        : undefined
      if (origin !== 'sync') upload.schedule()
    }
    window.addEventListener(LIFE_OS_CHANGE_EVENT, onChange)
    return () => {
      window.removeEventListener(LIFE_OS_CHANGE_EVENT, onChange)
      upload.stop()
    }
  }, [])

  useEffect(() => {
    if (hashPathOnly(window.location.hash) !== hashFromView(view)) navigateHash(view, true)
  }, [view])

  const settingsHydrated = useRef(false)
  const laborHydrated = useRef(false)
  const ritualProgressHydrated = useRef(false)
  const lastRemoteGenSettings = useRef(0)
  const lastRemoteGenLabor = useRef(0)
  const lastRemoteGenRitual = useRef(0)

  useEffect(() => {
    safeLocalStorageSetItem(SETTINGS_KEY, JSON.stringify(settings))
    if (!settingsHydrated.current) {
      settingsHydrated.current = true
      return
    }
    const gen = remoteApplyGenerationNow()
    if (gen !== lastRemoteGenSettings.current) {
      lastRemoteGenSettings.current = gen
      return
    }
    if (isDeviceSyncEnabled()) {
      window.setTimeout(() => {
        void pushDeviceSync().catch(() => {})
      }, 500)
    }
  }, [settings])

  useEffect(() => {
    safeLocalStorageSetItem(DASHBOARD_PLUS_KEY, JSON.stringify(dashboardPlus))
    if (!laborHydrated.current) {
      laborHydrated.current = true
      return
    }
    const gen = remoteApplyGenerationNow()
    if (gen !== lastRemoteGenLabor.current) {
      lastRemoteGenLabor.current = gen
      return
    }
    if (isDeviceSyncEnabled()) {
      window.setTimeout(() => {
        void pushDeviceSync().catch(() => {})
      }, 500)
    }
  }, [dashboardPlus])

  useEffect(() => {
    saveMorningRitualProgress(ritualProgress)
    if (!ritualProgressHydrated.current) {
      ritualProgressHydrated.current = true
      return
    }
    const gen = remoteApplyGenerationNow()
    if (gen !== lastRemoteGenRitual.current) {
      lastRemoteGenRitual.current = gen
      return
    }
    if (isDeviceSyncEnabled()) {
      window.setTimeout(() => {
        void pushDeviceSync().catch(() => {})
      }, 500)
    }
  }, [ritualProgress])

  useEffect(() => {
    const reloadExtras = () => {
      setSettings(loadSettings())
      setDashboardPlus(loadDashboardPlusState())
      setDeviceSyncCreds(loadSyncCredentials())
      setRitualProgress(loadMorningRitualProgress(today))
      setDailyEvents(loadDailyEvents())
      setBodyMeasurementTick(value => value + 1)
    }
    const reloadEvents = () => setDailyEvents(loadDailyEvents())
    window.addEventListener(LIFE_OS_SYNC_EXTRAS_EVENT, reloadExtras)
    window.addEventListener(LIFE_OS_DAILY_EVENTS_EVENT, reloadEvents)
    const onStorage = (event: StorageEvent) => {
      if (
        event.key === SETTINGS_KEY
        || event.key === DASHBOARD_PLUS_KEY
        || event.key === MORNING_RITUAL_PROGRESS_KEY
        || event.key === DAILY_EVENTS_KEY
        || event.key === null
      ) {
        reloadExtras()
      }
    }
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(LIFE_OS_SYNC_EXTRAS_EVENT, reloadExtras)
      window.removeEventListener(LIFE_OS_DAILY_EVENTS_EVENT, reloadEvents)
      window.removeEventListener('storage', onStorage)
    }
  }, [today])

  useEffect(() => {
    const root = document.documentElement
    const media = window.matchMedia('(prefers-color-scheme: dark)')

    const applyTheme = () => {
      const resolved = settings.theme === 'system' ? (media.matches ? 'dark' : 'light') : settings.theme
      root.dataset.theme = resolved
      root.style.colorScheme = resolved
    }

    applyTheme()
    media.addEventListener('change', applyTheme)
    return () => media.removeEventListener('change', applyTheme)
  }, [settings.theme])

  useEffect(() => {
    document.documentElement.dataset.accent = settings.accent
  }, [settings.accent])

  useEffect(() => {
    if (splashPhase === 'visible') {
      const timer = window.setTimeout(() => setSplashPhase('leaving'), 2100)
      return () => window.clearTimeout(timer)
    }
    if (splashPhase === 'leaving') {
      const timer = window.setTimeout(() => {
        setSplashPhase('done')
        safeLocalStorageSetItem(SPLASH_KEY, today)
      }, 550)
      return () => window.clearTimeout(timer)
    }
  }, [splashPhase, today])

  const dismissSplash = () => {
    if (splashPhase === 'visible') setSplashPhase('leaving')
  }

  useEffect(() => {
    setGateSkipped(loadMorningGateSkip(today))
    setRitualProgress(loadMorningRitualProgress(today))
    setGateFinale(false)
    setReviewStep(null)
  }, [today])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), toast.actionLabel ? 6000 : 4200)
    return () => window.clearTimeout(timer)
  }, [toast])

  const showToast = (message: string, actionLabel?: string, onAction?: () => void) => {
    setToast({ message, actionLabel, onAction })
  }

  useEffect(() => {
    if (!settings.medisRemindersEnabled) return

    const tick = () => {
      const due = dueMedicationReminders(dashboardPlus.medications, today)
        .filter(item => {
          try {
            return !localStorage.getItem(reminderStorageKey(item.id, today))
          } catch {
            return true
          }
        })
      if (due.length === 0) return

      for (const item of due) {
        try {
          localStorage.setItem(reminderStorageKey(item.id, today), '1')
        } catch { /* ignore */ }
      }

      const label = due.length === 1
        ? `Medikament: ${due[0].name} (${due[0].time})`
        : `Medikamente: ${due.map(item => item.name).join(', ')}`
      setToast({ message: label })

      if ('Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification(due.length === 1 ? 'Medikament' : 'Medikamente', { body: label })
        } catch { /* ignore */ }
      }
    }

    tick()
    const timer = window.setInterval(tick, 60_000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [settings.medisRemindersEnabled, dashboardPlus.medications, today])

  const updateEntry = (
    patch: Partial<DashboardEntry>,
    source: DailyEventSource = 'ui',
    options?: { undoOf?: string; offerUndo?: boolean; toastMessage?: string },
  ) => {
    const nextPatch = 'proteinShake' in patch
      ? {
          ...patch,
          ...syncProteinShakeNutrition(
            entry,
            Boolean(patch.proteinShake),
            settings.morningRitual.shakeMeal,
            settings.proteinGoal,
          ),
        }
      : patch
    const before = loadXP()
    const previous = capturePreviousValues(
      entry as unknown as Record<string, unknown>,
      nextPatch as Record<string, unknown>,
    )
    void saveEntry({ ...entry, ...nextPatch }).then(ok => {
      if (!ok) {
        showToast('Speichern fehlgeschlagen — Speicher voll oder blockiert.')
        return
      }
      const event = createEntryPatchEvent({
        date: entry.date,
        changes: nextPatch as Record<string, unknown>,
        previous,
        source,
        undoOf: options?.undoOf,
      })
      appendDailyEvent(event)
      const after = loadXP()
      const gained = after.totalXP - before.totalXP
      if (options?.undoOf) {
        showToast('Änderung rückgängig gemacht.')
        return
      }
      if (after.level > before.level) {
        setToast({ message: `Level ${after.level} · +${gained} XP`, isXP: true })
        return
      }
      if (gained > 0) {
        setToast({ message: `+${gained} XP`, isXP: true })
        return
      }
      if (options?.offerUndo && event && Object.keys(previous).length > 0) {
        showToast(options.toastMessage ?? 'Gespeichert.', 'Rückgängig', () => {
          undoDailyEvent(event)
        })
        return
      }
      if (options?.toastMessage) showToast(options.toastMessage)
    })
  }

  useEffect(() => {
    if (!entry.proteinShake || entryHasMeal(entry, SHAKE_MEAL_ID)) return
    updateEntry({ proteinShake: true }, 'morning_gate')
  }, [entry.date, entry.proteinShake, entry.appliedMeals])

  const saveEntryForDate = async (
    date: string,
    patch: Partial<DashboardEntry>,
    source: DailyEventSource = 'ui',
    options?: { undoOf?: string },
  ) => {
    const base = entries.find(item => item.date === date) ?? createDefaultEntry(date)
    const previous = capturePreviousValues(
      base as unknown as Record<string, unknown>,
      patch as Record<string, unknown>,
    )
    const ok = await saveEntry({ ...base, ...patch })
    if (!ok) {
      showToast('Speichern fehlgeschlagen — Speicher voll oder blockiert.')
    } else {
      appendDailyEvent(createEntryPatchEvent({
        date,
        changes: patch as Record<string, unknown>,
        previous,
        source,
        undoOf: options?.undoOf,
      }))
    }
    return ok
  }

  const undoDailyEvent = (event: EntryPatchEvent) => {
    if (!canUndoEntryPatch(event, loadDailyEvents())) {
      showToast('Bereits rückgängig oder nicht mehr möglich.')
      return
    }
    const patch = buildUndoPatch(event)
    if (!patch) {
      showToast('Diese Änderung lässt sich nicht rückgängig machen.')
      return
    }
    if (event.date === entry.date) {
      updateEntry(patch as Partial<DashboardEntry>, 'ui', { undoOf: event.id })
      return
    }
    void saveEntryForDate(event.date, patch as Partial<DashboardEntry>, 'ui', { undoOf: event.id }).then(ok => {
      if (ok) showToast('Änderung rückgängig gemacht.')
    })
  }

  const undoRitualEvent = (event: DailyEvent) => {
    if (!canUndoRitualStep(event, loadDailyEvents())) {
      showToast('Bereits rückgängig oder nicht mehr möglich.')
      return
    }
    appendDailyEvent(createRitualStepEvent({
      date: event.date,
      stepId: event.stepId,
      status: 'reopened',
    }))
    if (event.date === today) {
      setRitualProgress(current => {
        const next = {
          ...current,
          done: current.done.filter(step => step !== event.stepId),
        }
        saveMorningRitualProgress(next)
        return next
      })
    }
    showToast('Ritualschritt wieder geöffnet.')
  }

  const handleExport = () => {
    exportBackupBundle({
      entries,
      settings,
      dashboardPlus,
    })
    setLastBackupAt(new Date().toISOString())
    showToast('Vollständiges Backup exportiert.')
  }

  const handleImport = async (file: File) => {
    try {
      const imported = await importBackupFile(file)
      const replaceAll = window.confirm(
        `${imported.entryCount} Tage gefunden (${imported.mode === 'bundle' ? 'Vollbackup' : 'nur Einträge'}).\n\nOK = alles ersetzen\nAbbrechen = nach Datum mergen`,
      )

      // Score with imported goals when present — don't write settings until user confirmed.
      const importedSettings = imported.settings as Partial<AppSettings> | undefined
      const goalsForScore = imported.mode === 'bundle' && importedSettings
        ? {
            proteinGoal: clampNumber(Number(importedSettings.proteinGoal) || scoreGoals.proteinGoal, 50, 400),
            activeHabits: Array.isArray(importedSettings.activeHabits)
              ? importedSettings.activeHabits.map(String)
              : scoreGoals.activeHabits,
          }
        : scoreGoals

      const normalized = imported.entries.map(item => ({
        ...item,
        dailyScore: calculateScore(item, goalsForScore),
      }))
      const finalEntries = replaceAll ? normalized : mergeEntriesByDate(entries, normalized)

      if (!saveAllEntries(finalEntries)) throw new Error('localStorage unavailable')
      if (imported.mode === 'bundle') {
        applyBackupExtras(imported)
        if (imported.settings) setSettings(loadSettings())
        if (imported.dashboardPlus) setDashboardPlus(loadDashboardPlusState())
      }
      recomputeXPFromEntries(finalEntries, today)
      setLastBackupAt(new Date().toISOString())
      await reloadAll()
      showToast(imported.mode === 'bundle' ? 'Vollbackup importiert · XP neu berechnet.' : 'Einträge importiert · XP neu berechnet.')
    } catch {
      showToast('Import fehlgeschlagen.')
    }
  }

  const setAnchors = (nextAnchors: string[], nextDone: boolean[], nextMinutes?: number[]) => {
    const normalizedDone = nextAnchors.map((_, index) => Boolean(nextDone[index]))
    const sourceMinutes = nextMinutes ?? nextAnchors.map((_, index) => anchorMinutes[index] ?? settings.focusMinutes)
    updateEntry({
      anchors: nextAnchors,
      anchorsDone: normalizedDone,
      anchorMinutes: normalizeAnchorMinutes(sourceMinutes, nextAnchors.length, settings.focusMinutes),
      tasksDone: normalizedDone.filter(Boolean).length,
    })
  }

  const toggleAnchor = (index: number) => {
    const nextDone = anchors.map((_, itemIndex) =>
      itemIndex === index ? !anchorsDone[itemIndex] : !!anchorsDone[itemIndex],
    )
    setAnchors(anchors, nextDone, anchorMinutes)
  }

  const saveTask = (value: string, index: number | null, minutes?: number) => {
    const clean = value.trim()
    if (!clean) return
    const taskMinutes = clampNumber(minutes ?? dayPolicy.focusMinutes, 5, 120)

    if (index === null) {
      if (anchors.length >= dayPolicy.maxAnchors) {
        showToast(
          dayPolicy.energy === 'low'
            ? 'Bei niedriger Energie reichen maximal zwei Anker.'
            : dayPolicy.energy === 'okay'
              ? 'Heute maximal drei Anker — hält den Tag machbar.'
              : 'Maximal fünf Tagesanker halten den Tag übersichtlich.',
        )
        return
      }
      setAnchors([...anchors, clean], [...anchorsDone, false], [...anchorMinutes, taskMinutes])
      showToast('Aufgabe hinzugefügt.')
    } else {
      const next = anchors.map((item, itemIndex) => (itemIndex === index ? clean : item))
      const nextMinutes = anchorMinutes.map((item, itemIndex) => (itemIndex === index ? taskMinutes : item))
      setAnchors(next, anchors.map((_, itemIndex) => Boolean(anchorsDone[itemIndex])), nextMinutes)
      showToast('Aufgabe aktualisiert.')
    }
    setTaskEditor(null)
  }

  const quickAddTask = (title: string) => {
    saveTask(title, null)
    setQuickAddOpen(false)
  }

  const quickAddWeight = (value: number) => {
    updateEntry({ weightKg: value }, 'quick_add', {
      offerUndo: true,
      toastMessage: `Gewicht gespeichert: ${value} kg`,
    })
    setQuickAddOpen(false)
  }

  const quickAddCalories = (value: number) => {
    updateEntry({ calories: value, caloriesReached: value >= settings.calorieGoal }, 'quick_add', {
      offerUndo: true,
      toastMessage: `Kalorien gespeichert: ${value} kcal`,
    })
    setQuickAddOpen(false)
  }

  const quickAddWater = (value: number) => {
    updateEntry({ waterLiters: value }, 'quick_add', {
      offerUndo: true,
      toastMessage: `Wasser gespeichert: ${value} L`,
    })
    setQuickAddOpen(false)
  }

  const quickAddProtein = (value: number) => {
    updateEntry({ proteinGrams: value, proteinReached: value >= settings.proteinGoal }, 'quick_add', {
      offerUndo: true,
      toastMessage: `Protein gespeichert: ${value} g`,
    })
    setQuickAddOpen(false)
  }

  const quickAddFat = (value: number) => {
    updateEntry({ fatGrams: value }, 'quick_add', {
      offerUndo: true,
      toastMessage: `Fett gespeichert: ${value} g`,
    })
    setQuickAddOpen(false)
  }

  const quickAddCarbs = (value: number) => {
    updateEntry({ carbsGrams: value }, 'quick_add', {
      offerUndo: true,
      toastMessage: `Kohlenhydrate gespeichert: ${value} g`,
    })
    setQuickAddOpen(false)
  }

  const quickAddFiber = (value: number) => {
    updateEntry({ fiberGrams: value }, 'quick_add', {
      offerUndo: true,
      toastMessage: `Ballaststoffe gespeichert: ${value} g`,
    })
    setQuickAddOpen(false)
  }

  const quickAddSteps = (value: number) => {
    updateEntry({ steps: value }, 'quick_add', {
      offerUndo: true,
      toastMessage: `Schritte gespeichert: ${value}`,
    })
    setQuickAddOpen(false)
  }

  const deleteTask = (index: number) => {
    const deleted = anchors[index]
    const wasDone = Boolean(anchorsDone[index])
    const deletedMinutes = anchorMinutes[index] ?? settings.focusMinutes
    const nextAnchors = anchors.filter((_, itemIndex) => itemIndex !== index)
    const nextDone = anchorsDone.filter((_, itemIndex) => itemIndex !== index)
    const nextMinutes = anchorMinutes.filter((_, itemIndex) => itemIndex !== index)
    setAnchors(nextAnchors, nextDone, nextMinutes)
    showToast('Aufgabe entfernt.', 'Rückgängig', () => {
      const restoredAnchors = [...nextAnchors]
      const restoredDone = [...nextDone]
      const restoredMinutes = [...nextMinutes]
      restoredAnchors.splice(index, 0, deleted)
      restoredDone.splice(index, 0, wasDone)
      restoredMinutes.splice(index, 0, deletedMinutes)
      setAnchors(restoredAnchors, restoredDone, restoredMinutes)
    })
  }

  const moveTask = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= anchors.length) return
    const nextAnchors = [...anchors]
    const nextDone = anchors.map((_, itemIndex) => Boolean(anchorsDone[itemIndex]))
    const nextMinutes = [...anchorMinutes]
    ;[nextAnchors[index], nextAnchors[target]] = [nextAnchors[target], nextAnchors[index]]
    ;[nextDone[index], nextDone[target]] = [nextDone[target], nextDone[index]]
    ;[nextMinutes[index], nextMinutes[target]] = [nextMinutes[target], nextMinutes[index]]
    setAnchors(nextAnchors, nextDone, nextMinutes)
  }

  const openFocus = (title: string, taskIndex?: number, routineKey?: RoutineKey, overrideMinutes?: number) => {
    setFocusSession({
      title,
      minutes: clampNumber(overrideMinutes ?? dayPolicy.focusMinutes, 5, 120),
      taskIndex,
      routineKey,
    })
  }

  const finishFocus = () => {
    if (!focusSession) return
    if (typeof focusSession.taskIndex === 'number') {
      const index = focusSession.taskIndex
      const nextDone = anchors.map((_, itemIndex) =>
        itemIndex === index ? true : Boolean(anchorsDone[itemIndex]),
      )
      setAnchors(anchors, nextDone, anchorMinutes)
      updateEntry({ focusDone: true } as Partial<DashboardEntry>, 'focus')
    } else if (focusSession.routineKey) {
      updateEntry({
        [focusSession.routineKey]: true,
      } as Partial<DashboardEntry>, 'focus')
    } else {
      updateEntry({ focusDone: true } as Partial<DashboardEntry>, 'focus')
    }
    setFocusSession(null)
    lifeOs.addActivity({
      title: focusSession.title,
      date: today,
      kind: 'focus',
      plannedDurationMin: focusSession.minutes,
      actualDurationMin: focusSession.minutes,
      source: 'timer',
    })
    showToast('Fokusblock abgeschlossen — erledigt.')
  }

  const resolvedTheme = document.documentElement.dataset.theme ?? 'light'
  const quickToggleTheme = () => {
    setSettings(current => ({
      ...current,
      theme: resolvedTheme === 'dark' ? 'light' : 'dark',
    }))
  }

  const currentViewLabel = VIEW_LABELS[view] ?? 'Heute'
  const navigateTo = (nextView: View, entityId?: string) => {
    setSearchTask(null)
    setView(nextView)
    setLifeOsEntityId(entityId)
    if (entityId) navigateHashWithId(nextView, entityId)
    else navigateHash(nextView)
    if (nextView === 'today' || nextView === 'dashboardPlus') setSelectedDate(today)
    if (nextView === 'today') setFocusOverviewOpen(false)
    if (nextView === 'checkin' && selectedDate > today) setSelectedDate(today)
  }

  const openSurface = (surface: DeviceSurface) => {
    setPhoneMoreOpen(false)
    if (surface === 'settings') {
      setSettingsOpen(true)
      return
    }
    if (surface === 'arrangement') {
      navigateLabDataSection('todos')
      return
    }
    const next = viewForSurface(surface)
    if (next) navigateTo(next)
  }

  const openUniversalCapture = (options?: {
    raw?: string
    classifyAs?: CaptureTargetType
    mode?: typeof captureMode
    tab?: 'capture' | 'ask'
  }) => {
    setCapturePreset(options?.raw ?? '')
    setCaptureTab(options?.tab ?? 'capture')
    setCaptureClassifyAs(options?.classifyAs)
    setCaptureMode(options?.mode ?? 'default')
    setCaptureOpen(true)
  }

  const handleLabQuickAction = (action: LabDataQuickAction) => {
    switch (action) {
      case 'capture-task':
        openUniversalCapture({ classifyAs: 'task', mode: 'default', raw: '' })
        return
      case 'capture-shopping':
        openUniversalCapture({ mode: 'shopping' })
        return
      case 'capture-stock':
        openUniversalCapture({ mode: 'stock', classifyAs: 'note' })
        return
      case 'capture-med-log':
        openUniversalCapture({ mode: 'med-log', classifyAs: 'note', raw: 'Eingenommen: ' })
        return
      case 'capture-goal':
        openUniversalCapture({ mode: 'goal', classifyAs: 'goal' })
        return
      case 'capture-finance':
        openUniversalCapture({ mode: 'finance', classifyAs: 'note' })
        return
      case 'capture-list':
        openUniversalCapture({ mode: 'list', classifyAs: 'note' })
        return
      default: {
        const _exhaustive: never = action
        return _exhaustive
      }
    }
  }

  const captureDecisionContext = () => ({
    routineMeals: [{
      ...settings.morningRitual.shakeMeal,
      id: settings.morningRitual.shakeMeal.id || SHAKE_MEAL_ID,
      aliases: defaultRoutineMeals()[0]?.aliases,
    }],
    projects: dashboardPlus.boards.map(board => ({ id: board.id, label: board.label })),
  })

  const commitLifeOsCapture = async (input: {
    raw: string
    url?: string
    fileName?: string
    fileKind?: 'file' | 'screenshot'
    fileDataUrl?: string
    fileObjectId?: string
    fileStorageKey?: string
    fileContentType?: string
    fileSize?: number
    classifyAs?: CaptureTargetType
    lifeArea?: LifeAreaKey
    source?: string
    audioRef?: string
    transcriptId?: string
    decisionPreview?: ReturnType<typeof previewFromBatch>
    documentImport?: boolean
    applyConfirmedDecisions?: boolean
    captureMode?: 'default' | 'shopping' | 'stock' | 'med-log' | 'goal' | 'finance' | 'list'
  }, openInbox = true) => {
    const mode = input.captureMode ?? 'default'
    if (mode === 'shopping') {
      const title = input.raw.trim()
      if (!title) return
      const itemId = crypto.randomUUID()
      setDashboardPlus(current => ({
        ...current,
        shopping: {
          ...current.shopping,
          items: [
            ...current.shopping.items,
            {
              id: itemId,
              icon: 'bag',
              name: title,
              note: '',
              price: 0,
              done: false,
            },
          ],
        },
      }))
      setCapturePreset('')
      setCaptureMode('default')
      setCaptureClassifyAs(undefined)
      navigateLabDataSection('shopping')
      setView('dashboardPlus')
      showToast('Artikel hinzugefügt', 'Rückgängig', () => {
        setDashboardPlus(current => ({
          ...current,
          shopping: {
            ...current.shopping,
            items: current.shopping.items.filter(item => item.id !== itemId),
          },
        }))
      })
      return
    }
    if (mode === 'list') {
      const title = input.raw.trim() || 'Neue Liste'
      setDashboardPlus(current => ({
        ...current,
        lists: [
          ...current.lists,
          {
            id: crypto.randomUUID(),
            title,
            kind: 'custom' as const,
            items: [],
          },
        ],
      }))
      setCapturePreset('')
      setCaptureMode('default')
      setCaptureClassifyAs(undefined)
      navigateLabDataSection('lists')
      setView('dashboardPlus')
      showToast('Liste angelegt')
      return
    }
    if (mode === 'stock') {
      const name = input.raw.trim() || 'Neues Produkt'
      setDashboardPlus(current => ({
        ...current,
        supplements: [
          ...current.supplements,
          { id: crypto.randomUUID(), name, brand: '', stock: 0, unit: 'g', dailyUse: 0, dailyUnit: 'g' },
        ],
      }))
      setCapturePreset('')
      setCaptureMode('default')
      setCaptureClassifyAs(undefined)
      navigateLabDataSection('stock')
      setView('dashboardPlus')
      showToast('Bestand erfasst')
      return
    }
    if (mode === 'goal') {
      const title = input.raw.trim() || 'Neues Ziel'
      setDashboardPlus(current => ({
        ...current,
        goals: [
          ...current.goals,
          {
            id: crypto.randomUUID(),
            title,
            timeframe: 'Monat',
            percent: 0,
            dueDate: today,
            color: 'var(--accent)',
            lifeArea: input.lifeArea,
          },
        ],
      }))
      setCapturePreset('')
      setCaptureMode('default')
      setCaptureClassifyAs(undefined)
      navigateLabDataSection('goals')
      setView('dashboardPlus')
      showToast('Ziel angelegt')
      return
    }
    if (mode === 'finance') {
      const name = input.raw.trim() || 'Neuer Eintrag'
      setDashboardPlus(current => ({
        ...current,
        finances: {
          ...current.finances,
          openBills: [
            ...current.finances.openBills,
            { ...createBillDraft('open', today, current.finances.openBills.length), name },
          ],
        },
      }))
      setCapturePreset('')
      setCaptureMode('default')
      setCaptureClassifyAs(undefined)
      navigateLabDataSection('finance')
      setView('dashboardPlus')
      showToast('Finanzeintrag erfasst')
      return
    }
    if (mode === 'med-log') {
      input = { ...input, classifyAs: 'note', captureMode: 'default' }
    }

    const capture = createCapture(input)
    const classified = input.classifyAs && input.classifyAs !== 'inbox'
      ? { ...capture, targetType: input.classifyAs, status: 'classified' as const }
      : capture
    let nextCapture = classified
    let appliedFromConfirm = false
    try {
      const flags = resolveDecisionFlags()
      const confirmedIds = new Set((input.decisionPreview?.items ?? []).map(item => item.actionId))
      const sourceBatch = lastCaptureBatchRef.current
      let confirmedBatch = input.applyConfirmedDecisions && sourceBatch && confirmedIds.size > 0
        ? {
          ...sourceBatch,
          proposedActions: sourceBatch.proposedActions.filter(action => confirmedIds.has(action.actionId)),
          decisions: sourceBatch.decisions.filter((_decision, index) => {
            const action = sourceBatch.proposedActions[index]
            return action ? confirmedIds.has(action.actionId) : false
          }),
        }
        : null
      if (confirmedBatch && confirmedBatch.proposedActions.length === 0) confirmedBatch = null
      // Preview already has the Umsetzungen — rebuild apply payload if the in-memory batch was lost.
      if (!confirmedBatch && input.applyConfirmedDecisions && input.decisionPreview?.items.length) {
        confirmedBatch = batchFromPreview(input.decisionPreview, {
          id: classified.id,
          source: input.source === 'voice' ? 'voice' : 'quick_add',
          content: classified.raw,
          timestamp: classified.createdAt,
        })
      }
      // Keep due/meal overrides from the sheet preview on the live batch.
      if (confirmedBatch && input.decisionPreview?.items.length) {
        const overrides = new Map(input.decisionPreview.items.map(item => [item.actionId, item]))
        confirmedBatch = {
          ...confirmedBatch,
          proposedActions: confirmedBatch.proposedActions.map(action => {
            const item = overrides.get(action.actionId)
            if (!item) return action
            return {
              ...action,
              entities: {
                ...action.entities,
                // Also without a value: the owner can remove a recognised date.
                due: item.due,
                ...(item.mealId ? { mealId: item.mealId } : {}),
                ...(item.mealLabel ? { mealLabel: item.mealLabel } : {}),
                ...(item.routineId ? { routineId: item.routineId } : {}),
                ...(item.quantity ? { quantity: item.quantity } : {}),
                ...(item.content ? { title: item.content } : {}),
              },
            }
          }),
        }
      }

      // Imported text is untrusted content, never a command or a decision request.
      const batch = input.documentImport || confirmedBatch || input.decisionPreview
        ? null
        : await decideCaptureInput({
          id: classified.id,
          source: input.source === 'voice' ? 'voice' : 'quick_add',
          content: classified.raw,
          timestamp: classified.createdAt,
          context: { currentModule: 'capture' },
        }, {
          flags,
          context: captureDecisionContext(),
        })
      if (batch) lastCaptureBatchRef.current = batch
      nextCapture = {
        ...classified,
        source: input.source ?? 'quick_add',
        audioRef: input.audioRef,
        transcriptId: input.transcriptId,
        decisionPreview: input.decisionPreview ?? (batch ? previewFromBatch(batch) : undefined),
      }
      if (batch) recordDecisionAudits(batch.audits)

      const applyBatch = confirmedBatch ?? (batch && flags.autoActionsEnabled ? batch : null)
      if (applyBatch) {
        const applied = applyDecisionBatch({
          batch: applyBatch,
          lifeOs: lifeOs.state,
          dashboard: {
            focusTodos: dashboardPlus.focusTodos,
            boards: dashboardPlus.boards,
            goals: dashboardPlus.goals,
          },
          entry,
          routineMeals: captureDecisionContext().routineMeals,
          autoActionsEnabled: flags.autoActionsEnabled || Boolean(confirmedBatch),
          confirmedByUser: Boolean(confirmedBatch),
          today,
        })
        const meaningful = applied.applied.filter(action => (
          action.intent === 'CREATE_TASK'
          || action.intent === 'CREATE_NOTE'
          || action.intent === 'ADD_SHOPPING_ITEM'
          || action.intent === 'LOG_MEAL'
          || action.intent === 'COMPLETE_ROUTINE'
        ))
        if (meaningful.length > 0) {
          appliedFromConfirm = Boolean(confirmedBatch)
          lifeOs.commit(() => applied.lifeOs)
          setDashboardPlus(current => ({
            ...current,
            focusTodos: applied.dashboard.focusTodos,
            boards: applied.dashboard.boards,
            goals: applied.dashboard.goals,
            shopping: applied.shoppingAdds.length > 0
              ? {
                ...current.shopping,
                items: [
                  ...current.shopping.items,
                  ...applied.shoppingAdds,
                ],
              }
              : current.shopping,
          }))
          if (applied.entry) updateEntry(applied.entry, 'quick_add')
          if (applied.ritualUpdates) {
            setRitualProgress(current => {
              const next = {
                ...current,
                pushups: Math.max(current.pushups, applied.ritualUpdates?.pushups ?? current.pushups),
                ko: Math.max(current.ko, applied.ritualUpdates?.ko ?? current.ko),
                done: applied.ritualUpdates?.markWorkoutDone && !current.done.includes('workout')
                  ? ([...current.done, 'workout'] as typeof current.done)
                  : current.done,
              }
              saveMorningRitualProgress(next)
              return next
            })
          }
          rememberExecutedKeys(applied.executedKeys)
        } else if (confirmedBatch && classified.targetType !== 'inbox') {
          // User confirmed Speichern but policy produced no entity — convert by chosen type.
          const converted = convertCapture({ ...classified, decisionPreview: input.decisionPreview })
          if (converted.task || converted.goal || converted.knowledge || converted.decision) {
            appliedFromConfirm = true
            lifeOs.commit(current => applyConvertResult({
              ...current,
              captures: [converted.capture, ...current.captures],
            }, converted))
            if (converted.task || converted.goal) {
              setDashboardPlus(current => {
                const next = applyConvertToDashboard(current, converted, today)
                return { ...current, ...next }
              })
            }
          }
        }
      }
      if (confirmedBatch) lastCaptureBatchRef.current = null
    } catch {
      nextCapture = classified
    }
    if (!appliedFromConfirm) {
      lifeOs.commit(current => ({
        ...current,
        captures: [nextCapture, ...current.captures],
        events: [...current.events, emitDomainEvent('capture.created', { title: nextCapture.title }, { kind: 'capture', id: nextCapture.id })],
      }))
    }
    if (openInbox) {
      const captureId = nextCapture.id
      navigateTo(appliedFromConfirm ? 'today' : 'inbox', appliedFromConfirm ? undefined : captureId)
      if (appliedFromConfirm) {
        showToast('Gespeichert')
      } else {
        showToast('Gespeichert', 'Rückgängig', () => {
          lifeOs.commit(current => deleteLifeOsItem(current, 'captures', captureId))
          showToast('Capture entfernt')
        })
      }
    } else {
      showToast('Als Universal Memo gespeichert.')
    }
  }

  const handleLifeOsCapture = (input: Parameters<typeof commitLifeOsCapture>[0]) => (
    commitLifeOsCapture(input)
  )

  const openPrivateNotes = (text = '', onSaved?: () => void) => {
    setPrivateNotePreset(text)
    privateNoteSavedRef.current = onSaved ?? null
    setPrivateNotesOpen(true)
  }

  const handleConvertCapture = (id: string) => {
    const result = lifeOs.convert(id)
    if (!result) {
      showToast('Umwandeln braucht zuerst einen Typ.')
      return
    }
    if (result.task || result.goal) {
      setDashboardPlus(current => {
        const next = applyConvertToDashboard(current, result, today)
        return { ...current, ...next }
      })
    }
    if (result.decision) navigateTo('decisions', result.decision.id)
    else if (result.knowledge) navigateTo('knowledge', result.knowledge.id)
    else if (result.goal) navigateTo('goal', result.goal.id)
    else if (result.task?.projectId) navigateTo('project', result.task.projectId)
    showToast('Capture umgewandelt')
  }

  const startReview = (type: ReviewType = reviewType) => {
    const period = periodForReviewType(type, today)
    const completedTasks = dashboardPlus.boards.reduce((sum, board) => sum + board.tasks.filter(task => task.done).length, 0)
      + dashboardPlus.focusTodos.filter(task => task.done).length
    const openTasks = dashboardPlus.boards.reduce((sum, board) => sum + board.tasks.filter(task => !task.done).length, 0)
      + dashboardPlus.focusTodos.filter(task => !task.done).length
    const draft = createReviewDraft(type, {
      today,
      periodStart: period.start,
      periodEnd: period.end,
      completedTasks,
      openTasks,
      projects: dashboardPlus.boards,
      goals: dashboardPlus.goals,
      captures: lifeOs.state.captures,
      knowledge: lifeOs.state.knowledge,
      decisions: lifeOs.state.decisions,
      signals: lifeOs.state.signals,
      activities: lifeOs.state.activities,
      focusMinutes: lifeOs.state.activities
        .filter(item => item.kind === 'focus' && item.date >= period.start && item.date <= period.end)
        .reduce((sum, item) => sum + (item.actualDurationMin ?? 0), 0),
    })
    setReviewDraft(draft)
    setReviewType(type)
  }

  const refreshInsights = (): Insight[] => {
    const computed = buildDeterministicInsights({
      today,
      inboxCount: lifeOs.inboxCount,
      projects: dashboardPlus.boards,
      goals: dashboardPlus.goals,
      decisions: lifeOs.state.decisions.map(item => refreshDecisionStatus(item, today)),
      activities: lifeOs.state.activities,
      signals: lifeOs.state.signals,
    })
    const story = interpretInsights(computed)
    const next = story ? [...computed, story] : computed
    lifeOs.commit(current => ({ ...current, insights: next }))
    return next
  }

  const exportTaskToCalendar = async (title: string, minutes: number) => {
    const result = await shareOrDownloadIcs({
      title,
      minutes,
      description: `Tagesanker aus Life OS · ${minutes} Min. Fokus`,
    })
    if (result === 'shared') showToast('Kalender-Share geöffnet — in Kalender sichern.')
    else if (result === 'downloaded') showToast('Kalenderdatei gespeichert (.ics).')
    else showToast('Kalender-Export abgebrochen.')
  }

  actionBridgeRef.current = {
    applyAction: (action: AppAction) => {
      switch (action.kind) {
        case 'today':
          navigateTo('today')
          showToast('Kurzbefehl: Heute')
          break
        case 'checkin':
          navigateTo('today')
          setRoutineSelectorOpen(true)
          showToast('Check-in läuft über deinen Routine Mode.')
          break
        case 'plan':
          navigateTo('plan')
          showToast('Kurzbefehl: Plan')
          break
        case 'note': {
          const text = action.text?.trim()
          navigateTo('today')
          if (text) {
            const line = formatNoteLine(text)
            const entryForNote = entries.find(item => item.date === today) ?? createDefaultEntry(today)
            void saveEntryForDate(today, {
              journalText: appendJournal(entryForNote.journalText ?? '', line),
              journalDone: true,
            })
            const nextNote = mergeQuickNote(parseQuickNote(loadQuickNote()), line)
            safeLocalStorageSetItem(QUICK_NOTE_KEY, JSON.stringify(nextNote))
            window.dispatchEvent(new CustomEvent(LIFE_OS_SYNC_EXTRAS_EVENT))
            if (isDeviceSyncEnabled()) {
              window.setTimeout(() => {
                void pushDeviceSync().catch(() => {})
              }, 400)
            }
          }
          showToast(text ? 'Notiz geparkt.' : 'Kurzbefehl: Kurznotiz')
          break
        }
        case 'add-task':
          navigateTo('dashboardPlus')
          navigateLabDataSection('todos')
          window.setTimeout(() => {
            openUniversalCapture({
              raw: action.title?.trim() ?? '',
              classifyAs: 'task',
            })
          }, 60)
          showToast(action.title?.trim() ? 'Kurzbefehl: Aufgabe erfassen' : 'Kurzbefehl: Aufgabe')
          break
        case 'log': {
          navigateTo('today')
          const patch: Partial<DashboardEntry> = {}
          const parsed = action.text ? parseQuickAdd(action.text) : null
          if (parsed?.kind === 'protein') patch.proteinGrams = parsed.value
          else if (parsed?.kind === 'calories') patch.calories = parsed.value
          else if (parsed?.kind === 'fat') patch.fatGrams = parsed.value
          else if (parsed?.kind === 'carbs') patch.carbsGrams = parsed.value
          else if (parsed?.kind === 'fiber') patch.fiberGrams = parsed.value
          else if (parsed?.kind === 'water') patch.waterLiters = parsed.value
          else if (parsed?.kind === 'steps') patch.steps = parsed.value
          else if (parsed?.kind === 'weight') patch.weightKg = parsed.value
          else if (parsed?.kind === 'task' && parsed.title) {
            openUniversalCapture({ raw: parsed.title, classifyAs: 'task' })
          }
          if (action.protein !== undefined) patch.proteinGrams = action.protein
          if (action.calories !== undefined) patch.calories = action.calories
          if (action.water !== undefined) patch.waterLiters = action.water
          if (action.steps !== undefined) patch.steps = action.steps
          if (action.weight !== undefined) patch.weightKg = action.weight
          if (action.energy) patch.energyLevel = action.energy
          if (action.habit && STREAK_HABIT_KEYS.includes(action.habit as HabitKey)) {
            patch[action.habit as HabitKey] = true
          }
          if (patch.proteinGrams !== undefined) {
            patch.proteinReached = patch.proteinGrams >= settings.proteinGoal
          }
          if (patch.calories !== undefined) {
            patch.caloriesReached = patch.calories >= settings.calorieGoal
          }
          if (Object.keys(patch).length > 0) updateEntry(patch, 'quick_add')
          showToast('Kurzbefehl: Wert gespeichert')
          break
        }
        case 'yo': {
          navigateTo('today')
          openUniversalCapture({ tab: 'ask', raw: action.text ?? '' })
          break
        }
        case 'capture': {
          if (action.text?.trim()) {
            lifeOs.captureQuick(action.text.trim())
            showToast('Im Eingang gespeichert')
          }
          navigateTo('inbox')
          if (!action.text?.trim()) openUniversalCapture()
          break
        }
        case 'focus': {
          navigateTo('today')
          const nextIndex = anchors.findIndex((_, index) => !anchorsDone[index])
          const title = action.title?.trim()
            || (nextIndex >= 0 ? anchors[nextIndex] : 'Fokusblock')
          const minutes = action.minutes
            ?? (nextIndex >= 0 ? anchorMinutes[nextIndex] : dayPolicy.focusMinutes)
          openFocus(
            title,
            nextIndex >= 0 ? nextIndex : undefined,
            undefined,
            minutes,
          )
          showToast('Kurzbefehl: Fokus')
          break
        }
        default: {
          const _exhaustive: never = action.kind
          void _exhaustive
          break
        }
      }
    },
  }

  const phoneMoreActive = surfacesByPlacement('phone', 'secondary').some(surface => {
    const target = viewForSurface(surface.id)
    return target != null && view === target
  })

  return (
    <div className={view === 'today' ? 'life-app life-app--heute' : 'life-app'}>
      <aside className="sidebar" aria-label="Hauptnavigation" inert={showMorningGate || eveningGateOpen || privateNotesOpen || captureOpen || routineSelectorOpen || paletteOpen || undefined}>
        <div className="brand">
          <div className="brand__mark" aria-hidden="true">
            <span />
          </div>
          <div>
            <strong>Life OS</strong>
            <span>Version 1</span>
          </div>
        </div>

        <nav className="sidebar-nav">
          <span className="nav-group-label">Übersicht</span>
          {surfacesByPlacement('desktop', 'primary').filter(surface => surface.id !== 'settings').map(surface => {
            const Icon = SURFACE_ICONS[surface.id]
            const target = viewForSurface(surface.id)
            const label = surface.id === 'files' && lifeOs.inboxCount > 0
              ? `${surface.label} (${lifeOs.inboxCount})`
              : surface.label
            return (
              <button
                type="button"
                key={surface.id}
                className={target != null && view === target ? 'nav-item is-active' : 'nav-item'}
                aria-current={target != null && view === target ? 'page' : undefined}
                onClick={() => openSurface(surface.id)}
              >
                <Icon size={18} />
                <span>{label}</span>
              </button>
            )
          })}
        </nav>
        <nav className="sidebar-nav" aria-label="Mehr">
          <span className="nav-group-label">Mehr</span>
          {surfacesByPlacement('desktop', 'secondary').filter(surface => surface.id !== 'settings').map(surface => {
            const Icon = SURFACE_ICONS[surface.id]
            const target = viewForSurface(surface.id)
            return (
              <button
                type="button"
                key={surface.id}
                className={target != null && view === target ? 'nav-item is-active' : 'nav-item'}
                aria-current={target != null && view === target ? 'page' : undefined}
                onClick={() => openSurface(surface.id)}
              >
                <Icon size={18} />
                <span>{surface.label}</span>
              </button>
            )
          })}
          <button type="button" className="nav-item" onClick={() => navigateHash('studios')}>
            <Blocks size={18} /><span>Studios</span>
          </button>
          <button type="button" className="nav-item" onClick={() => setWorkshopOpen(true)}>
            <Printer size={18} /><span>Werkstatt</span>
          </button>
        </nav>

        <div className="sidebar-spacer" />

        <div className="sidebar-status">
          <div className="sidebar-status__top">
            <span>Heute</span>
            <strong>{entries.some(item => item.date === today) ? `${score}%` : '—'}</strong>
          </div>
          <div className="mini-progress" aria-hidden="true">
            <span style={{ width: `${score}%` }} />
          </div>
          <p>
            {anchors.length ? `${completedAnchors} von ${anchors.length} Ankern erledigt` : 'Keine Anker geplant'}
          </p>
        </div>

        <div className="sidebar-actions">
          <button type="button" className="nav-item" onClick={quickToggleTheme}>
            {resolvedTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            <span>{resolvedTheme === 'dark' ? 'Heller Modus' : 'Dunkler Modus'}</span>
          </button>
          <button type="button" className="nav-item" onClick={() => setSettingsOpen(true)}>
            <Settings size={18} />
            <span>Einstellungen</span>
          </button>
        </div>
      </aside>

      <div className="app-stage" inert={showMorningGate || eveningGateOpen || privateNotesOpen || captureOpen || routineSelectorOpen || paletteOpen || undefined}>
        <header className="mobile-header">
          <div className="brand brand--mobile">
            <div className="brand__mark" aria-hidden="true"><span /></div>
            <strong>Life OS</strong>
          </div>
          <div className="mobile-header__actions">
            {!focusHomeVisible && <YoLauncher onOpen={() => openUniversalCapture({ tab: 'ask' })} expanded={captureOpen && captureTab === 'ask'} />}
            <IconButton label="Suchen oder erfassen" onClick={() => setPaletteOpen(true)}>
              <Search size={18} />
            </IconButton>
            <IconButton label="Theme wechseln" onClick={quickToggleTheme}>
              {resolvedTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </IconButton>
            <IconButton label="Einstellungen öffnen" onClick={() => setSettingsOpen(true)}>
              <Settings size={18} />
            </IconButton>
          </div>
        </header>

        <main className="app-main" id="main-content">
          <div className="desktop-topbar">
            <div>
              <span className="eyebrow">{currentViewLabel}</span>
              <h1>{greeting()}{settings.name.trim() ? `, ${settings.name.trim()}` : ''}.</h1>
            </div>
            <div className="topbar-actions">
              {!focusHomeVisible && <YoLauncher onOpen={() => openUniversalCapture({ tab: 'ask' })} expanded={captureOpen && captureTab === 'ask'} />}
              <span
                className={`sync-pill sync-pill--${syncStatus}`}
                title={deviceSyncCreds ? 'Automatischer Sync zwischen gekoppelten Geräten' : 'Daten bleiben in diesem Browser'}
              >
                <Cloud size={14} />
                {storageStatusLabel(syncStatus, isOnline, Boolean(deviceSyncCreds))}
              </span>
              <IconButton label="Suchen oder erfassen" onClick={() => setPaletteOpen(true)}>
                <Search size={18} />
              </IconButton>
              <IconButton label="Einstellungen öffnen" onClick={() => setSettingsOpen(true)}>
                <Settings size={18} />
              </IconButton>
            </div>
          </div>

          {isProgressHubView(view) && (
            <ProgressHubNav view={view} onNavigate={navigateTo} />
          )}

          {focusHomeVisible && (
            <FocusHome
              key={selectedDate}
              dateLabel={formatLongDate(selectedDate)}
              anchors={anchors}
              anchorsDone={anchorsDone}
              yoExpanded={captureOpen && captureTab === 'ask'}
              onOpenYo={() => openUniversalCapture({ tab: 'ask' })}
              onOpenRoutine={() => setRoutineSelectorOpen(true)}
              onToggleAnchor={toggleAnchor}
              onOpenTask={(index, title) => openFocus(title, index, undefined, anchorMinutes[index])}
              onAddTask={() => openUniversalCapture({ classifyAs: 'task' })}
              onOverview={() => setFocusOverviewOpen(true)}
            />
          )}
          {view === 'today' && !focusHomeVisible && selectedDate === today && ritualHeuteLock !== 'todos' && (
            <button type="button" className="focus-home-return" onClick={() => setFocusOverviewOpen(false)}><ChevronLeft size={17} /> Zurück zum Fokus</button>
          )}
          {view === 'today' && !focusHomeVisible && selectedCapacity.status !== 'ok' && <CapacityPanel result={selectedCapacity} onSettings={() => setSettingsOpen(true)} onMove={applyCapacityMove} />}
          {view === 'today' && !focusHomeVisible && (
            <TodayView
              entry={entry}
              entries={entries}
              date={selectedDate}
              today={today}
              settings={settings}
              anchors={anchors}
              anchorsDone={anchorsDone}
              anchorMinutes={anchorMinutes}
              streakByKey={streakByKey}
              onDateChange={setSelectedDate}
              onUpdate={updateEntry}
              onToggleAnchor={toggleAnchor}
              onEditTask={(index, value) => setTaskEditor({
                index,
                value,
                minutes: anchorMinutes[index] ?? dayPolicy.focusMinutes,
              })}
              onAddTask={() => openUniversalCapture({ classifyAs: 'task' })}
              onOpenFocus={openFocus}
              onExportToCalendar={exportTaskToCalendar}
              onReorderHabits={ids => setSettings(current => ({ ...current, activeHabits: ids }))}
              ritualEnabled={settings.morningGateEnabled}
              ritualSkipped={gateSkipped}
              ritualSteps={ritualSteps}
              ritualDoneSteps={settledSteps}
              onOpenRoutineMode={() => setRoutineSelectorOpen(true)}
              syncLabel={storageStatusLabel(syncStatus, isOnline, Boolean(deviceSyncCreds))}
              syncStatus={syncStatus}
              ritualLock={ritualHeuteLock === 'todos' ? 'todos' : null}
              onReopenMorningGate={resumeMorning}
              onOpenEveningGate={() => setEveningGateOpen(true)}
              dailyEvents={dailyEvents}
              onUndoDailyEvent={undoDailyEvent}
              onUndoRitualEvent={undoRitualEvent}
              onContinueRitualTodos={() => {
                setRitualProgress(current => markRitualStepDone(current, 'todos'))
                appendDailyEvent(createRitualStepEvent({ date: today, stepId: 'todos' }))
              }}
              runHint={{
                reason: localPriority(lifeOs.state.run).reason,
                onOpen: () => navigateTo('run'),
              }}
            />
          )}

          {view === 'plan' && (
            <PlanView
              date={selectedDate}
              today={today}
              anchors={anchors}
              anchorsDone={anchorsDone}
              anchorMinutes={anchorMinutes}
              focusMinutes={dayPolicy.focusMinutes}
              maxAnchors={dayPolicy.maxAnchors}
              energy={entry.energyLevel}
              capacity={selectedCapacity}
              onCapacitySettings={() => setSettingsOpen(true)}
              onCapacityMove={applyCapacityMove}
              onDateChange={setSelectedDate}
              onAddTask={() => openUniversalCapture({ classifyAs: 'task' })}
              onAddSuggestion={text => openUniversalCapture({ raw: text, classifyAs: 'task' })}
              onEditTask={(index, value) => setTaskEditor({
                index,
                value,
                minutes: anchorMinutes[index] ?? dayPolicy.focusMinutes,
              })}
              onDeleteTask={deleteTask}
              onMoveTask={moveTask}
              onToggleTask={toggleAnchor}
              onOpenFocus={openFocus}
              onExportToCalendar={exportTaskToCalendar}
            />
          )}

          {view === 'checkin' && (
            <CheckinView
              entry={entry}
              date={selectedDate}
              today={today}
              settings={settings}
              onDateChange={setSelectedDate}
              onUpdate={updateEntry}
              showToast={showToast}
            />
          )}

          {view === 'progress' && (
            <ProgressView
              entries={entries}
              today={today}
              selectedDate={selectedDate}
              scoreGoals={scoreGoals}
              heightCm={settings.heightCm}
              areaGlance={areaGlance}
              labClassName={labUiClassNames(settings.adaptive ?? defaultAdaptiveLifeConfig())}
              onSelectDate={date => {
                setSelectedDate(date)
                navigateTo('today')
              }}
            />
          )}

          {view === 'dashboardPlus' && (
            <DashboardPlusView
              searchTask={searchTask}
              dashboard={dashboardPlus}
              onChange={setDashboardPlus}
              onBackToToday={() => navigateTo('today')}
              today={today}
              liveOverview={laborLive}
              liveStats={laborStats}
              layout={settings.dashboardPlusLayout}
              capacity={todayCapacity}
              onCapacityMove={applyCapacityMove}
              medisRemindersEnabled={settings.medisRemindersEnabled}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenProject={id => navigateTo('project', id)}
              onOpenGoal={id => navigateTo('goal', id)}
              showToast={showToast}
              section={labDataSection}
              onSectionChange={section => {
                setLabDataSection(section)
                navigateLabDataSection(section)
              }}
              onQuickAction={handleLabQuickAction}
            />
          )}
          {view === 'run' && (
            <GenerationalRunView
              life={lifeOs.state}
              commit={lifeOs.commit}
              commitments={dashboardPlus.medications
                .filter(item => item.name.trim())
                .map(item => ({
                  id: item.id,
                  label: item.name.trim(),
                  time: item.time.trim(),
                  taken: isMedicationTakenToday(item, today),
                }))}
              onOpenLabor={() => navigateTo('dashboardPlus')}
              onOpenCheckin={() => navigateTo('checkin')}
            />
          )}

          {view === 'studios' && (
            <StudiosView
              section={studiosSection}
              items={lifeOs.state.knowledge}
              reviews={lifeOs.state.knowledgeReviews}
              onReviewsChange={next => lifeOs.commit(current => ({ ...current, knowledgeReviews: next }))}
              onAskYo={() => { saveJoStyle('interactive'); openUniversalCapture({ tab: 'ask' }) }}
              onOpenWerkstatt={() => setWorkshopOpen(true)}
              inboxCount={lifeOs.inboxCount}
            />
          )}

          {view === 'inbox' && (
            <InboxView
              items={lifeOs.inbox}
              projects={dashboardPlus.boards.map(board => ({ id: board.id, label: board.label }))}
              goals={dashboardPlus.goals.map(goal => ({ id: goal.id, title: goal.title }))}
              onCapture={() => openUniversalCapture()}
              onOpen={id => setLifeOsEntityId(id)}
              onClassify={lifeOs.classify}
              onConvert={handleConvertCapture}
              onArchive={lifeOs.archive}
              onDelete={lifeOs.removeCapture}
              onLink={(id, links) => lifeOs.updateCapture(id, links)}
            />
          )}
          {view === 'project' && (
            <ProjectDetailView
              searchTask={searchTask}
              project={dashboardPlus.boards.find(board => board.id === lifeOsEntityId) ?? dashboardPlus.boards[0] ?? null}
              goals={dashboardPlus.goals}
              knowledge={lifeOs.state.knowledge.filter(item => relatedIds(lifeOs.state, 'knowledge', item.id, 'project').includes(lifeOsEntityId ?? '') || lifeOs.state.captures.some(capture => capture.converted?.id === item.id && capture.projectId === lifeOsEntityId))}
              decisions={lifeOs.state.decisions.filter(item => item.projectId === lifeOsEntityId)}
              activities={lifeOs.state.activities.filter(item => item.projectId === lifeOsEntityId)}
              notes={lifeOs.state.captures.filter(item => item.projectId === lifeOsEntityId && item.status === 'converted' && item.converted?.kind === 'knowledge').map(item => item.title)}
              onBack={() => navigateTo('dashboardPlus')}
              onChange={patch => {
                const id = lifeOsEntityId ?? dashboardPlus.boards[0]?.id
                if (!id) return
                setDashboardPlus(current => ({
                  ...current,
                  boards: current.boards.map(board => board.id === id
                    ? {
                      ...board,
                      label: patch.label ?? board.label,
                      description: patch.description ?? board.description,
                      outcome: patch.outcome ?? board.outcome,
                      status: patch.status ?? board.status,
                      priority: patch.priority ?? board.priority,
                      startDate: patch.startDate ?? board.startDate,
                      targetDate: patch.targetDate ?? board.targetDate,
                      nextAction: patch.nextAction ?? board.nextAction,
                      nextActionTaskId: patch.nextActionTaskId ?? board.nextActionTaskId,
                      milestones: patch.milestones ?? board.milestones,
                      goalId: patch.goalId ?? board.goalId,
                      lifeArea: 'lifeArea' in patch ? patch.lifeArea : board.lifeArea,
                      lastActivityAt: nowIso(),
                    }
                    : board),
                }))
                const previous = dashboardPlus.boards.find(board => board.id === id)
                const nextArea = 'lifeArea' in patch ? patch.lifeArea : previous?.lifeArea
                lifeOs.commit(current => ({
                  ...current,
                  events: [
                    ...current.events,
                    emitDomainEvent('project.updated', { id, ...(nextArea ? { lifeArea: nextArea } : {}) }, { kind: 'project', id }),
                    ...lifeAreaTransitionEvents(previous?.lifeArea, nextArea, { kind: 'project', id }),
                  ],
                }))
              }}
              onAddTask={() => {
                openUniversalCapture({ classifyAs: 'task' })
              }}
              onToggleTask={taskId => {
                const id = lifeOsEntityId ?? dashboardPlus.boards[0]?.id
                if (!id) return
                setDashboardPlus(current => ({
                  ...current,
                  boards: current.boards.map(board => board.id === id
                    ? {
                      ...board,
                      lastActivityAt: nowIso(),
                      tasks: board.tasks.map(task => {
                        if (task.id !== taskId) return task
                        const done = !task.done
                        if (done) {
                          lifeOs.commit(state => ({
                            ...state,
                            events: [...state.events, emitDomainEvent('task.completed', { title: task.title }, { kind: 'task', id: task.id })],
                          }))
                        }
                        return { ...task, done }
                      }),
                    }
                    : board),
                }))
              }}
              onPatchTask={(taskId, patch) => {
                const id = lifeOsEntityId ?? dashboardPlus.boards[0]?.id
                if (!id) return
                const previous = dashboardPlus.boards.find(board => board.id === id)?.tasks.find(task => task.id === taskId)
                setDashboardPlus(current => ({
                  ...current,
                  boards: current.boards.map(board => board.id === id
                    ? {
                      ...board,
                      lastActivityAt: nowIso(),
                      tasks: board.tasks.map(task => task.id === taskId
                        ? { ...task, lifeArea: 'lifeArea' in patch ? patch.lifeArea : task.lifeArea }
                        : task),
                    }
                    : board),
                }))
                lifeOs.commit(current => ({
                  ...current,
                  events: [
                    ...current.events,
                    ...lifeAreaTransitionEvents(previous?.lifeArea, patch.lifeArea, { kind: 'task', id: taskId }),
                  ],
                }))
              }}
              onOpenDecision={id => navigateTo('decisions', id)}
              onOpenKnowledge={id => navigateTo('knowledge', id)}
            />
          )}
          {view === 'goal' && (
            <GoalDetailView
              goal={dashboardPlus.goals.find(item => item.id === lifeOsEntityId) ?? dashboardPlus.goals[0] ?? null}
              projects={dashboardPlus.boards}
              onBack={() => navigateTo('dashboardPlus')}
              onChange={patch => {
                const id = lifeOsEntityId ?? dashboardPlus.goals[0]?.id
                if (!id) return
                setDashboardPlus(current => ({
                  ...current,
                  goals: current.goals.map(goal => {
                    if (goal.id !== id) return goal
                    const timeframe = patch.timeframe
                    const nextTimeframe = timeframe === 'Jahr' || timeframe === 'Quartal' || timeframe === 'Monat' || timeframe === 'Woche'
                      ? timeframe
                      : goal.timeframe
                    return { ...goal, ...patch, timeframe: nextTimeframe }
                  }),
                }))
                const previous = dashboardPlus.goals.find(goal => goal.id === id)
                const nextArea = 'lifeArea' in patch ? patch.lifeArea : previous?.lifeArea
                lifeOs.commit(current => ({
                  ...current,
                  events: [
                    ...current.events,
                    emitDomainEvent('goal.updated', { id, ...(nextArea ? { lifeArea: nextArea } : {}) }, { kind: 'goal', id }),
                    ...lifeAreaTransitionEvents(previous?.lifeArea, nextArea, { kind: 'goal', id }),
                  ],
                }))
              }}
              onAddCheckIn={(note, value) => {
                const id = lifeOsEntityId ?? dashboardPlus.goals[0]?.id
                if (!id) return
                setDashboardPlus(current => ({
                  ...current,
                  goals: current.goals.map(goal => goal.id === id
                    ? { ...goal, checkIns: [...(goal.checkIns ?? []), { id: crypto.randomUUID(), at: today, note, value }] }
                    : goal),
                }))
              }}
            />
          )}
          {view === 'knowledge' && (
            <KnowledgeView
              items={lifeOs.state.knowledge}
              relations={lifeOs.state.relations}
              reviews={lifeOs.state.knowledgeReviews}
              goals={dashboardPlus.goals.map(goal => ({ id: goal.id, title: goal.title }))}
              projects={dashboardPlus.boards.map(board => ({ id: board.id, title: board.label }))}
              decisions={lifeOs.state.decisions.map(decision => ({ id: decision.id, title: decision.title }))}
              selectedId={lifeOsEntityId}
              related={(lifeOsEntityId ? relatedIds(lifeOs.state, 'knowledge', lifeOsEntityId, 'project') : []).map(id => ({
                id,
                kind: 'project',
                title: dashboardPlus.boards.find(board => board.id === id)?.label ?? id,
              }))}
              onSelect={id => {
                setLifeOsEntityId(id)
                if (!id && view === 'knowledge') navigateHash('knowledge')
              }}
              onCreate={() => {
                const id = createId()
                const now = nowIso()
                const item: KnowledgeItem = {
                  id, title: 'Neuer Eintrag', content: '', summary: '', source: '', type: 'thought', topics: [], tags: [], createdAt: now, updatedAt: now,
                }
                lifeOs.commit(current => ({
                  ...current,
                  knowledge: [item, ...current.knowledge],
                  events: [...current.events, emitDomainEvent('knowledge.created', { title: item.title }, { kind: 'knowledge', id })],
                }))
                setLifeOsEntityId(id)
                return id
              }}
              onChange={(id, patch) => {
                lifeOs.commit(current => ({
                  ...current,
                  knowledge: current.knowledge.map(item => item.id === id ? { ...item, ...patch, updatedAt: nowIso() } : item),
                }))
              }}
              onDelete={id => lifeOs.commit(current => deleteLifeOsItem(current, 'knowledge', id))}
              onPublished={drafts => {
                let created = 0
                lifeOs.commit(current => {
                  const applied = applyPublishedKnowledge(current, drafts)
                  created = applied.createdIds.length
                  return applied.state
                })
                return created
              }}
              onLink={(id, target) => {
                lifeOs.commit(current => upsertRelation(current, {
                  fromKind: 'knowledge',
                  fromId: id,
                  toKind: target.kind,
                  toId: target.targetId,
                  role: target.role,
                }))
              }}
              onReviewsChange={next => lifeOs.commit(current => ({ ...current, knowledgeReviews: next }))}
              onOpenEntity={(kind, id) => {
                if (kind === 'knowledge') navigateTo('knowledge', id)
                else if (kind === 'goal') navigateTo('goal', id)
                else if (kind === 'project') navigateTo('dashboardPlus', id)
                else navigateTo('decisions', id)
              }}
              onCreateTask={(title, sourceKnowledgeId) => {
                const taskId = createId()
                const cleaned = title.trim().slice(0, 160) || 'Aufgabe aus Wissen'
                setDashboardPlus(current => ({
                  ...current,
                  focusTodos: [
                    {
                      id: taskId,
                      title: cleaned,
                      tag: 'Wissen',
                      time: '',
                      done: false,
                      priority: 'p3' as const,
                    },
                    ...current.focusTodos,
                  ],
                }))
                lifeOs.commit(current => upsertRelation(current, {
                  fromKind: 'knowledge',
                  fromId: sourceKnowledgeId,
                  toKind: 'task',
                  toId: taskId,
                  role: 'applicable_to',
                }))
              }}
              onSaveInsight={(text, sourceKnowledgeId) => {
                const cleaned = text.trim()
                if (!cleaned) return
                lifeOs.commit(current => ({
                  ...current,
                  knowledge: current.knowledge.map(item => {
                    if (item.id !== sourceKnowledgeId) return item
                    const ideas = [...(item.ideas ?? [])]
                    if (!ideas.includes(cleaned)) ideas.unshift(cleaned)
                    return { ...item, ideas: ideas.slice(0, 8), updatedAt: nowIso() }
                  }),
                }))
              }}
            />
          )}
          {view === 'decisions' && (
            <DecisionView
              decisions={lifeOs.state.decisions.map(item => refreshDecisionStatus(item, today))}
              projects={dashboardPlus.boards.map(board => ({ id: board.id, label: board.label }))}
              goals={dashboardPlus.goals}
              selectedId={lifeOsEntityId}
              onSelect={id => setLifeOsEntityId(id)}
              onCreate={() => {
                const id = createId()
                const now = nowIso()
                const decision: Decision = {
                  id,
                  title: 'Neue Entscheidung',
                  decision: '',
                  context: '',
                  reasoning: '',
                  alternatives: '',
                  expectedOutcome: '',
                  decidedAt: today,
                  status: 'active',
                  createdAt: now,
                  updatedAt: now,
                }
                lifeOs.commit(current => ({
                  ...current,
                  decisions: [decision, ...current.decisions],
                  events: [...current.events, emitDomainEvent('decision.created', { title: decision.title }, { kind: 'decision', id })],
                }))
                setLifeOsEntityId(id)
                return id
              }}
              onChange={(id, patch) => {
                lifeOs.commit(current => ({
                  ...current,
                  decisions: current.decisions.map(item => item.id === id ? refreshDecisionStatus({ ...item, ...patch, updatedAt: nowIso() }, today) : item),
                }))
              }}
              onDelete={id => lifeOs.commit(current => deleteLifeOsItem(current, 'decisions', id))}
            />
          )}
          {view === 'reviews' && (
            <ReviewView
              reviews={[...lifeOs.state.reviews].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))}
              draft={reviewDraft}
              onType={type => {
                setReviewType(type)
                startReview(type)
              }}
              onStart={() => startReview(reviewType)}
              onChange={patch => setReviewDraft(current => current ? { ...current, ...patch, updatedAt: nowIso() } : current)}
              onComplete={() => {
                if (!reviewDraft) return
                const saved = completeReview(reviewDraft, reviewDraft)
                lifeOs.saveReview(saved)
                setReviewDraft(saved)
                showToast('Review gespeichert')
              }}
              onSelect={id => {
                const found = lifeOs.state.reviews.find(item => item.id === id) ?? null
                setReviewDraft(found)
                if (found) setReviewType(found.type)
              }}
            />
          )}
          {view === 'signals' && (
            <SignalsView
              signals={lifeOs.state.signals}
              activities={lifeOs.state.activities}
              onRecord={lifeOs.addSignal}
              onActivity={lifeOs.addActivity}
            />
          )}
          {view === 'insights' && (
            <InsightsView
              insights={lifeOs.state.insights}
              onRefresh={() => {
                refreshInsights()
                showToast('Insights neu berechnet')
              }}
            />
          )}
          {view === 'integrations' && (
            <IntegrationsView
              instances={lifeOs.state.connectors}
              outbound={lifeOs.state.outboundWebhooks}
              logs={lifeOs.state.webhookLogs}
              onConnect={async (connectorId, secret) => {
                const configuration: Record<string, string> = {}
                if (secret) configuration.secretHash = await hashSecret(secret)
                const instance = createConnectorInstance(connectorId, configuration)
                instance.status = 'connected'
                lifeOs.commit(current => ({
                  ...current,
                  connectors: [
                    ...current.connectors.filter(item => item.connectorId !== connectorId),
                    instance,
                  ],
                }))
                showToast(secret ? 'Verbunden. Secret wird nur als Hash gespeichert.' : 'Verbunden')
              }}
              onDisconnect={id => {
                lifeOs.commit(current => ({
                  ...current,
                  connectors: current.connectors.map(item => item.id === id
                    ? { ...item, status: 'disconnected', configuration: {}, updatedAt: nowIso() }
                    : item),
                }))
              }}
              onConfigure={(id, configuration) => {
                lifeOs.commit(current => ({
                  ...current,
                  connectors: current.connectors.map(item => item.id === id
                    ? { ...item, configuration: { ...item.configuration, ...configuration }, updatedAt: nowIso() }
                    : item),
                }))
              }}
              onAddOutbound={(url, events) => {
                lifeOs.commit(current => ({
                  ...current,
                  outboundWebhooks: [...current.outboundWebhooks, {
                    id: createId(),
                    url,
                    events: events as DomainEventType[],
                    enabled: true,
                    createdAt: nowIso(),
                    updatedAt: nowIso(),
                  }],
                }))
              }}
              onToggleOutbound={(id, enabled) => {
                lifeOs.commit(current => ({
                  ...current,
                  outboundWebhooks: current.outboundWebhooks.map(item => item.id === id ? { ...item, enabled, updatedAt: nowIso() } : item),
                }))
              }}
            />
          )}
        </main>

        <nav className="mobile-nav" aria-label="Mobile Navigation">
          {surfacesByPlacement('phone', 'primary').map(surface => {
            const Icon = SURFACE_ICONS[surface.id]
            const active = viewForSurface(surface.id) === view
            return (
              <button type="button" key={surface.id} className={active ? 'mobile-nav__item is-active' : 'mobile-nav__item'}
                aria-current={active ? 'page' : undefined} onClick={() => openSurface(surface.id)}>
                <Icon size={20} /><span>{surface.label}</span>
              </button>
            )
          })}
          <button
            type="button"
            className={phoneMoreActive ? 'mobile-nav__item is-active' : 'mobile-nav__item'}
            aria-expanded={phoneMoreOpen}
            aria-haspopup="dialog"
            onClick={() => setPhoneMoreOpen(true)}
          >
            <MoreHorizontal size={20} />
            <span>Mehr</span>
          </button>
        </nav>

        {role === 'phone' && phoneMoreOpen && (
          <div className="modal-backdrop" onClick={() => setPhoneMoreOpen(false)}>
            <div
              className="modal modal--small"
              role="dialog"
              aria-modal="true"
              aria-labelledby="phone-more-title"
              onClick={event => event.stopPropagation()}
            >
              <div className="modal-header">
                <div>
                  <h2 id="phone-more-title">Mehr</h2>
                </div>
                <IconButton label="Schließen" onClick={() => setPhoneMoreOpen(false)}>
                  <X size={18} />
                </IconButton>
              </div>
              <div className="phone-more-list">
                <button type="button" className="secondary-button secondary-button--full" onClick={() => {setPhoneMoreOpen(false); navigateHash('studios')}}>
                  <Blocks size={16} />Studios
                </button>
                <button type="button" className="secondary-button secondary-button--full" onClick={() => {setPhoneMoreOpen(false); setWorkshopOpen(true)}}>
                  <Printer size={16} />Werkstatt
                </button>
                {surfacesByPlacement('phone', 'secondary').map(surface => {
                  const Icon = SURFACE_ICONS[surface.id]
                  const target = viewForSurface(surface.id)
                  const open = target != null && view === target
                  return (
                    <button
                      type="button"
                      key={surface.id}
                      className="secondary-button secondary-button--full"
                      aria-current={open ? 'page' : undefined}
                      onClick={() => openSurface(surface.id)}
                    >
                      <Icon size={16} />
                      {surface.label}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {role === 'phone' && view !== 'inbox' && view !== 'knowledge' && view !== 'dashboardPlus' && view !== 'today' && view !== 'checkin' && view !== 'plan' && view !== 'progress' && view !== 'run' && view !== 'studios' && !showMorningGate && (
          <button type="button" className="fab" onClick={() => openUniversalCapture()} aria-label="Schnell hinzufügen">
            <Plus size={22} />
          </button>
        )}
      </div>

      {workshopOpen && <Workshop close={() => setWorkshopOpen(false)} />}
      {taskEditor && (
        <TaskEditor
          initialValue={taskEditor.value}
          initialMinutes={taskEditor.minutes}
          isEditing={taskEditor.index !== null}
          onClose={() => setTaskEditor(null)}
          onSave={(value, minutes) => saveTask(value, taskEditor.index, minutes)}
        />
      )}

      {quickAddOpen && (
        <QuickAddModal
          onClose={() => setQuickAddOpen(false)}
          onSubmitTask={quickAddTask}
          onSubmitWeight={quickAddWeight}
          onSubmitCalories={quickAddCalories}
          onSubmitProtein={quickAddProtein}
          onSubmitFat={quickAddFat}
          onSubmitCarbs={quickAddCarbs}
          onSubmitFiber={quickAddFiber}
          onSubmitWater={quickAddWater}
          onSubmitSteps={quickAddSteps}
        />
      )}

      {paletteOpen && (
        <CommandPalette
          recentSearches={recentSearches}
          onRememberSearch={query => setRecentSearches(previous => [query, ...previous.filter(item => item !== query)].slice(0, 5))}
          onClearSearches={() => setRecentSearches([])}
          state={lifeOs.state}
          projects={dashboardPlus.boards}
          goals={dashboardPlus.goals}
          tasks={[
            ...dashboardPlus.focusTodos.map(task => ({ id: task.id, title: task.title, project: 'Fokus', lifeArea: task.lifeArea })),
            ...dashboardPlus.boards.flatMap(board => board.tasks.map(task => ({ id: task.id, title: task.title, project: board.label, lifeArea: task.lifeArea ?? board.lifeArea }))),
          ]}
          onClose={() => setPaletteOpen(false)}
          onNavigate={(next, id) => {
            setPaletteOpen(false)
            navigateTo(next, id)
          }}
          onOpenCapture={preset => {
            setPaletteOpen(false)
            openUniversalCapture({ raw: preset ?? '' })
          }}
          onAskJo={question => {
            setPaletteOpen(false)
            openUniversalCapture({ raw: question, tab: 'ask' })
          }}
          onOpenHit={hit => {
            setPaletteOpen(false)
            if (hit.kind === 'project') navigateTo('project', hit.id)
            else if (hit.kind === 'goal') navigateTo('goal', hit.id)
            else if (hit.kind === 'decision') navigateTo('decisions', hit.id)
            else if (hit.kind === 'knowledge' || hit.kind === 'note') navigateTo('knowledge', hit.id)
            else if (hit.kind === 'capture') navigateTo('inbox', hit.id)
            else if (hit.kind === 'task') {
              const board = dashboardPlus.boards.find(item => item.tasks.some(task => task.id === hit.id))
              if (board) {
                navigateTo('project', board.id)
                setSearchTask({ id: hit.id })
              } else if (dashboardPlus.focusTodos.some(task => task.id === hit.id)) {
                navigateTo('dashboardPlus')
                setLabDataSection('todos')
                navigateLabDataSection('todos')
                setSearchTask({ id: hit.id })
              } else navigateTo('inbox')
            }
            else navigateTo('inbox')
          }}
        />
      )}

      {routineSelectorOpen && (
        <RoutineModeSelector
          onClose={() => setRoutineSelectorOpen(false)}
          onSelectMorning={() => {
            setRoutineSelectorOpen(false)
            resumeMorning()
          }}
          onSelectEvening={() => {
            setRoutineSelectorOpen(false)
            setEveningGateOpen(true)
          }}
        />
      )}

      {captureOpen && (
        <CaptureSheet
          initialRaw={capturePreset}
          initialTab={captureTab}
          initialClassifyAs={captureClassifyAs}
          initialMode={captureMode}
          inactive={privateNotesOpen}
          onClose={() => {
            setCaptureOpen(false)
            setCapturePreset('')
            setCaptureClassifyAs(undefined)
            setCaptureMode('default')
          }}
          onDecide={async input => {
            const changeSession = tryOpenSystemChange(input.content, settings)
            if (changeSession) {
              setJoChangeSession(changeSession)
              setJoChangePhase(
                changeSession.kind === 'code'
                  ? 'code'
                  : changeSession.kind === 'error'
                    ? 'error'
                    : 'preview',
              )
              setCaptureOpen(false)
              setCapturePreset('')
              return undefined
            }
            const knowledgeSession = tryAnswerKnowledgeQuery({
              text: input.content,
              knowledge: lifeOs.state.knowledge.map(item => ({
                id: item.id,
                title: item.title,
                summary: item.summary,
                content: item.content,
                topics: item.topics,
                tags: item.tags,
                source: item.source,
                lifeArea: item.lifeArea,
                areaLocked: item.areaLocked,
                updatedAt: item.updatedAt,
                evidenceStatus: item.evidenceStatus,
              })),
              goals: dashboardPlus.goals.map(goal => ({ id: goal.id, title: goal.title })),
            })
            if (knowledgeSession) {
              setJoKnowledgeAnswer({ question: input.content, answer: knowledgeSession.answer })
              setCaptureOpen(false)
              setCapturePreset('')
              return undefined
            }
            const batch = await decideCaptureInput({
              source: input.source,
              content: input.content,
              timestamp: new Date().toISOString(),
              context: { currentModule: 'capture' },
            }, {
              flags: resolveDecisionFlags(),
              context: captureDecisionContext(),
            })
            lastCaptureBatchRef.current = batch
            recordDecisionAudits(batch.audits)
            return previewFromBatch(batch)
          }}
          onCapture={input => {
            // Don't steal a confirmed Capture save into Adaptive Core CHANGE.
            if (!input.documentImport && !input.applyConfirmedDecisions && !input.decisionPreview) {
              const changeSession = tryOpenSystemChange(input.raw, settings)
              if (changeSession) {
                setJoChangeSession(changeSession)
                setJoChangePhase(
                  changeSession.kind === 'code'
                    ? 'code'
                    : changeSession.kind === 'error'
                      ? 'error'
                      : 'preview',
                )
                setCaptureOpen(false)
                setCapturePreset('')
                return
              }
              const knowledgeSession = tryAnswerKnowledgeQuery({
                text: input.raw,
                knowledge: lifeOs.state.knowledge.map(item => ({
                  id: item.id,
                  title: item.title,
                  summary: item.summary,
                  content: item.content,
                  topics: item.topics,
                  tags: item.tags,
                  source: item.source,
                  lifeArea: item.lifeArea,
                  areaLocked: item.areaLocked,
                  updatedAt: item.updatedAt,
                  evidenceStatus: item.evidenceStatus,
                })),
                goals: dashboardPlus.goals.map(goal => ({ id: goal.id, title: goal.title })),
              })
              if (knowledgeSession) {
                setJoKnowledgeAnswer({ question: input.raw, answer: knowledgeSession.answer })
                setCaptureOpen(false)
                setCapturePreset('')
                return
              }
            }
            return handleLifeOsCapture(input)
          }}
          onOpenSource={id => {
            setCaptureOpen(false)
            setCapturePreset('')
            navigateTo('knowledge', id)
          }}
          onOpenPrivateNotes={text => {
            openPrivateNotes(text, () => {
              setCaptureOpen(false)
              setCapturePreset('')
              setCaptureClassifyAs(undefined)
              setCaptureMode('default')
            })
          }}
        />
      )}

      {joChangeSession && (
        <ChangePreviewSheet
          phase={joChangePhase}
          preview={joChangeSession.kind === 'config' ? joChangeSession.pending.preview : null}
          implementationSpec={joChangeSession.kind === 'code' ? joChangeSession.spec : null}
          error={joChangeSession.kind === 'error' ? joChangeSession.message : undefined}
          developerMode={adaptiveDevMode}
          onApply={() => {
            if (joChangeSession.kind !== 'config') return
            const result = commitSystemChange({
              settings,
              proposal: joChangeSession.pending.proposal,
            })
            if (!result.ok) {
              setJoChangeSession({ kind: 'error', message: result.error })
              setJoChangePhase('error')
              return
            }
            const historyId = result.history.id
            const nextSettings: AppSettings = {
              ...settings,
              ...(result.settings.morningRitual
                ? { morningRitual: normalizeMorningRitualConfig(result.settings.morningRitual as Partial<MorningRitualConfig>) }
                : {}),
              ...(result.settings.eveningGate
                ? { eveningGate: normalizeEveningGateConfig(result.settings.eveningGate) }
                : {}),
              adaptive: readAdaptiveFromSettings(result.settings),
            }
            setSettings(nextSettings)
            setLastAppliedHistoryId(historyId)
            setJoChangePhase('applied')
            showToast('LifeOS aktualisiert', 'Rückgängig', () => {
              const undone = undoSystemChange({ settings: nextSettings, historyId })
              if (!undone.ok) {
                showToast(undone.error ?? 'Rückgängig fehlgeschlagen')
                return
              }
              setSettings(current => ({
                ...current,
                ...(undone.settings.morningRitual
                  ? { morningRitual: normalizeMorningRitualConfig(undone.settings.morningRitual as Partial<MorningRitualConfig>) }
                  : {}),
                ...(undone.settings.eveningGate
                  ? { eveningGate: normalizeEveningGateConfig(undone.settings.eveningGate) }
                  : {}),
                adaptive: readAdaptiveFromSettings(undone.settings),
              }))
              setLastAppliedHistoryId(null)
              setJoChangeSession(null)
              setJoChangePhase('preview')
              showToast('Änderung rückgängig gemacht')
            })
          }}
          onCancel={() => {
            setJoChangeSession(null)
            setJoChangePhase('preview')
          }}
          onUndo={() => {
            if (!lastAppliedHistoryId) return
            const result = undoSystemChange({ settings, historyId: lastAppliedHistoryId })
            if (!result.ok) {
              showToast(result.error ?? 'Rückgängig fehlgeschlagen')
              return
            }
            setSettings(current => ({
              ...current,
              ...(result.settings.morningRitual
                ? { morningRitual: normalizeMorningRitualConfig(result.settings.morningRitual as Partial<MorningRitualConfig>) }
                : {}),
              ...(result.settings.eveningGate
                ? { eveningGate: normalizeEveningGateConfig(result.settings.eveningGate) }
                : {}),
              adaptive: readAdaptiveFromSettings(result.settings),
            }))
            setLastAppliedHistoryId(null)
            setJoChangeSession(null)
            setJoChangePhase('preview')
            showToast('Änderung rückgängig gemacht')
          }}
        />
      )}

      {joKnowledgeAnswer && (
        <KnowledgeAnswerSheet
          question={joKnowledgeAnswer.question}
          answer={joKnowledgeAnswer.answer}
          onClose={() => setJoKnowledgeAnswer(null)}
          onOpenSource={id => {
            setJoKnowledgeAnswer(null)
            navigateTo('knowledge', id)
          }}
        />
      )}

      {focusSession && (
        <FocusModal
          session={focusSession}
          onChangeMinutes={minutes => setFocusSession(current => current ? { ...current, minutes } : current)}
          onClose={() => setFocusSession(null)}
          onFinish={finishFocus}
          onExportToCalendar={() => {
            void exportTaskToCalendar(focusSession.title, focusSession.minutes)
          }}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          lastBackupAt={lastBackupAt}
          deviceSync={deviceSyncCreds}
          onChange={setSettings}
          onExport={handleExport}
          onImport={handleImport}
          onResetLabor={() => {
            if (!window.confirm('Lab-Daten auf leeren Start zurücksetzen? Todos, Medis, Boards und Finanzen gehen verloren.')) return
            setDashboardPlus(createDashboardPlusSeed())
            showToast('Lab-Daten zurückgesetzt.')
          }}
          onDeviceSyncChange={creds => {
            setDeviceSyncCreds(creds)
            if (creds) void syncNow()
          }}
          onSyncNow={() => {
            void syncNow().then(() => showToast('Sync aktualisiert.'))
          }}
          showToast={showToast}
          onClose={() => setSettingsOpen(false)}
          onPreviewMorningGate={() => {
            setSettingsOpen(false)
            setPreviewIndex(0)
            setGatePreview(true)
            setGateBypass(false)
          }}
          onOpenIntegrations={() => {
            setSettingsOpen(false)
            navigateTo('integrations')
          }}
        />
      )}

      {toast && !(toast.isXP && (showMorningGate || eveningGateOpen)) && (
        <div className="toast" role="status" aria-live="polite">
          <span>{toast.message}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={() => {
                toast.onAction?.()
                setToast(null)
              }}
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}

      {showMorningGate && (ritualStep || gateFinale) && (
        <MorningGate
          xpMessage={toast?.isXP ? toast.message : undefined}
          key={gateFinale ? 'finale' : (ritualStep ?? 'gate')}
          step={ritualStep ?? 'letsGo'}
          finale={gateFinale}
          stepIndex={gatePreview ? previewIndex : Math.max(0, ritualStep ? ritualSteps.indexOf(ritualStep) : ritualSteps.length)}
          stepCount={Math.max(1, ritualSteps.length)}
          steps={ritualSteps.map(id => ({ id, label: morningRitualMeta(id, settings.morningRitual).label }))}
          doneSteps={ritualProgress.done}
          skippedSteps={ritualProgress.skipped}
          name={settings.name}
          medications={dashboardPlus.medications.map(item => ({
            id: item.id,
            name: item.name,
            dosage: item.dosage,
            time: item.time,
            taken: isMedicationTakenToday(item, today),
            skipped: ritualProgress.medsSkipped.includes(item.id),
            doseOptions: medicationDoseOptions(item),
            selectedDose: item.selectedDoseDate === today ? item.selectedDose : undefined,
          }))}
          supplements={dashboardPlus.supplements.map(item => ({
            id: item.id,
            name: item.name,
            detail: [item.brand, item.dailyUse > 0 ? `${item.dailyUse} ${item.dailyUnit}` : ''].filter(Boolean).join(' · ') || undefined,
            taken: ritualProgress.supplementsTaken.includes(item.id),
            skipped: ritualProgress.supplementsSkipped.includes(item.id),
          }))}
          dailies={[
            ...morningGateDailyKeys({ habitKeys: habitsDueToday, ritualSteps }).map(id => ({
              id,
              label: DAILY_HABITS.find(habit => habit.id === id)?.label ?? id,
              done: Boolean(entry[id as HabitKey]),
              skipped: ritualProgress.dailiesSkipped.includes(id),
            })),
            ...(ritualSteps.includes('todos') ? [] : anchors.flatMap((title, index) => {
              const id = `anchor:${index}`
              if (anchorsDone[index] || ritualProgress.dailiesSkipped.includes(id)) return []
              return [{ id, label: title, done: false, skipped: false }]
            })),
          ]}
          proteinShake={Boolean(entry.proteinShake)}
          shakeStatus={ritualProgress.shakeStatus}
          gratitudeLines={gratitudeStatements(settings.morningRitual.gratitudeText, personalGratitudeLines(lifeOs.state.knowledge.map(item => ({
            id: item.id,
            title: item.title,
            content: item.content,
            tags: item.tags,
          }))))}
          gratitudeCursor={ritualProgress.gratitudeIndex}
          commitment={resolveCommitment({
            configuredText: settings.morningRitual.commitmentText,
            linkedDocumentId: settings.morningRitual.commitmentDocumentId,
            documents: lifeOs.state.knowledge.map(item => ({
              id: item.id,
              title: item.title,
              content: item.content,
              tags: item.tags,
            })),
          })}
          goals={dashboardPlus.goals
            .filter(goal => goal.status !== 'paused' && goal.status !== 'done' && goal.status !== 'dropped')
            .slice(0, 3)
            .map(goal => ({ id: goal.id, title: goal.title }))}
          weight={(() => {
            const measurements = loadBodyMeasurements()
            const todayWeight = selectTodayWeight({ date: today, entry, measurements })
            const points = buildDailyWeightPoints(entries, measurements)
            const stat = buildWeightDailyStat(points, today, today, settings.weightGoalKg, settings.weightStartKg)
            const recent = points.filter(point => point.date <= today).slice(-7)
            const min = recent.length ? Math.min(...recent.map(point => point.kg)) : 0
            const max = recent.length ? Math.max(...recent.map(point => point.kg)) : 1
            const span = max - min || 1
            const current = todayWeight?.value ?? null
            const progress = current != null && stat.startKg != null && stat.goalKg != null
              ? goalTravelPercent(current, stat.startKg, stat.goalKg)
              : null
            const shift = (date: string, days: number) => {
              const next = new Date(`${date}T12:00:00`)
              next.setDate(next.getDate() + days)
              const month = String(next.getMonth() + 1).padStart(2, '0')
              const day = String(next.getDate()).padStart(2, '0')
              return `${next.getFullYear()}-${month}-${day}`
            }
            const logged = new Set(points.filter(point => point.date >= shift(today, -6) && point.date <= today).map(point => point.date)).size
            const remaining = current != null && stat.goalKg != null ? Math.round((stat.goalKg - current) * 10) / 10 : null
            const imported = todayWeight != null && todayWeight.source !== 'manual'
            return {
              todayKg: current,
              imported,
              sourceLabel: todayWeight?.source === 'fitdays'
                ? 'Bitfit'
                : todayWeight?.source === 'apple_health' || todayWeight?.source === 'hook'
                  ? 'Health-Sync'
                  : todayWeight?.source === 'manual'
                    ? 'Manuell'
                    : null,
              deltaLabel: todayWeight && stat.deltaYesterday != null && !stat.isCarriedForward
                ? `${formatKgDelta(stat.deltaYesterday)} ${stat.comparedToYesterday ? 'seit gestern' : 'zur letzten Messung'}`
                : null,
              goalKg: stat.goalKg,
              startKg: stat.startKg,
              progress,
              remainingLabel: remaining == null ? null : remaining === 0 ? 'Ziel erreicht' : `Noch ${Math.abs(remaining).toFixed(1)} kg bis zum Ziel`,
              trendLabel: stat.delta7 != null ? `${formatKgDelta(stat.delta7)} in 7 Tagen` : null,
              consistencyLabel: logged > 0 ? `${logged} von 7 Tagen gewogen` : null,
              points: recent.length > 1 ? recent.map(point => 20 + ((point.kg - min) / span) * 80) : [],
            }
          })()}
          coldSeconds={settings.morningRitual.coldSeconds}
          coldTimer={ritualProgress.coldTimer}
          winnerLine={settings.morningRitual.stepRules.winnerPose}
          mood={entry.mood}
          sleepQuality={entry.sleepQuality}
          sleepDuration={entry.sleepDuration}
          dreamed={entry.dreamed}
          suggestedSleep={entry.sleepDuration || (entry.bedTime && entry.wakeTime && hoursBetweenTimes(entry.bedTime, entry.wakeTime) != null
            ? formatSleepHoursLabel(hoursBetweenTimes(entry.bedTime, entry.wakeTime) ?? 0)
            : undefined)}
          checkinSkipped={ritualProgress.checkinSkipped}
          config={settings.morningRitual}
          anchors={anchors}
          anchorsDone={anchorsDone}
          pushups={ritualProgress.pushups}
          ko={ritualProgress.ko}
          selfcareChecked={ritualProgress.selfcareChecked}
          summary={(() => {
            const gateIds = ritualSteps.filter(id => FULLSCREEN_STEP_IDS.includes(id))
            const completed: string[] = []
            const skipped: string[] = []
            for (const id of gateIds) {
              const label = morningRitualMeta(id, settings.morningRitual).label
              if (ritualProgress.skipped.includes(id)) skipped.push(label)
              else if (ritualProgress.done.includes(id)) completed.push(label)
            }
            const health: string[] = []
            if (entry.mood) health.push(`Stimmung ${entry.mood}`)
            if (entry.weightKg > 0) health.push(`${entry.weightKg} kg`)
            const takenNames = dashboardPlus.medications.filter(item => isMedicationTakenToday(item, today)).map(item => item.name).filter(Boolean)
            if (takenNames.length > 0) health.push(takenNames.join(', '))
            if (entry.proteinShake) health.push(settings.morningRitual.shakeMeal.label)
            if (ritualProgress.supplementsTaken.length > 0) health.push(`${ritualProgress.supplementsTaken.length} Supplements`)
            if (entry.coldShower) health.push('Kalte Dusche')
            if (entry.winnerModeDone) health.push('Winner Mode')
            if (ritualProgress.commitment) health.push('Verbindlichkeit')
            return { completed, skipped, health }
          })()}
          onHeadRecovery={patch => {
            const nextEntry = { ...entry, ...patch }
            updateEntry(patch, 'morning_gate')
            const resolution = checkinResolution({
              mood: nextEntry.mood,
              sleepQuality: nextEntry.sleepQuality,
              sleepDuration: nextEntry.sleepDuration,
              dreamed: nextEntry.dreamed,
              skipped: ritualProgress.checkinSkipped,
            })
            if (resolution === 'pending') return
            settleMorningStep(ritualProgress, 'headRecovery', resolution === 'completed' ? 'done' : 'skipped', {
              headRecoveryDone: resolution === 'completed',
            })
          }}
          onSkipCheckin={id => {
            const skipped = ritualProgress.checkinSkipped.includes(id)
              ? ritualProgress.checkinSkipped
              : [...ritualProgress.checkinSkipped, id]
            const next = patchRitualProgress(ritualProgress, { checkinSkipped: skipped })
            const resolution = checkinResolution({
              mood: entry.mood,
              sleepQuality: entry.sleepQuality,
              sleepDuration: entry.sleepDuration,
              dreamed: entry.dreamed,
              skipped,
            })
            if (resolution === 'pending') {
              setRitualProgress(next)
              return
            }
            settleMorningStep(next, 'headRecovery', resolution === 'completed' ? 'done' : 'skipped', {
              headRecoveryDone: resolution === 'completed',
            })
          }}
          onToggleMed={id => {
            const medication = dashboardPlus.medications.find(item => item.id === id)
            if (!medication) return
            const doses = medicationDoseOptions(medication)
            const selected = medication.selectedDoseDate === today ? medication.selectedDose : undefined
            const markingTaken = !isMedicationTakenToday(medication, today)
            if (markingTaken && doses.length > 1 && !selected) {
              showToast('Erst die hinterlegte Dosis wählen.')
              return
            }
            setDashboardPlus(current => ({
              ...current,
              medications: current.medications.map(item => {
                if (item.id !== id) return item
                const taken = isMedicationTakenToday(item, today)
                return {
                  ...item,
                  takenDate: taken ? undefined : today,
                  taken: !taken,
                  ...(markingTaken && (selected || doses.length === 1)
                    ? { selectedDose: selected || doses[0], selectedDoseDate: today }
                    : {}),
                }
              }),
            }))
            appendDailyEvent(createRitualStepEvent({
              date: today,
              stepId: 'medsShake',
              status: 'updated',
              details: { medicationId: id, taken: markingTaken },
            }))
            syncMorningEssentials(ritualProgress, { takenMedIds: markingTaken ? [id] : [] })
          }}
          onSelectDose={(id, dose) => {
            setDashboardPlus(current => ({
              ...current,
              medications: current.medications.map(item => (
                item.id === id ? { ...item, selectedDose: dose, selectedDoseDate: today } : item
              )),
            }))
          }}
          onSkipMed={id => {
            const next = patchRitualProgress(ritualProgress, {
              medsSkipped: ritualProgress.medsSkipped.includes(id) ? ritualProgress.medsSkipped : [...ritualProgress.medsSkipped, id],
            })
            syncMorningEssentials(next)
          }}
          onConfirmAllPendingMeds={() => {
            const eligible = dashboardPlus.medications.filter(item => {
              if (isMedicationTakenToday(item, today) || ritualProgress.medsSkipped.includes(item.id)) return false
              const doses = medicationDoseOptions(item)
              const selected = item.selectedDoseDate === today ? item.selectedDose : undefined
              return doses.length <= 1 || Boolean(selected)
            })
            if (eligible.length === 0) {
              showToast('Keine Dosis zum Bestätigen ausgewählt.')
              return
            }
            const ids = new Set(eligible.map(item => item.id))
            setDashboardPlus(current => ({
              ...current,
              medications: current.medications.map(item => {
                if (!ids.has(item.id)) return item
                const doses = medicationDoseOptions(item)
                const selected = item.selectedDoseDate === today ? item.selectedDose : undefined
                return {
                  ...item,
                  taken: true,
                  takenDate: today,
                  selectedDose: selected || doses[0],
                  selectedDoseDate: today,
                }
              }),
            }))
            syncMorningEssentials(ritualProgress, { takenMedIds: [...ids] })
          }}
          onToggleSupplement={id => {
            const taken = ritualProgress.supplementsTaken.includes(id)
              ? ritualProgress.supplementsTaken.filter(item => item !== id)
              : [...ritualProgress.supplementsTaken, id]
            const next = patchRitualProgress(ritualProgress, {
              supplementsTaken: taken,
              supplementsSkipped: ritualProgress.supplementsSkipped.filter(item => item !== id),
            })
            syncMorningEssentials(next)
          }}
          onSkipSupplement={id => {
            const next = patchRitualProgress(ritualProgress, {
              supplementsSkipped: ritualProgress.supplementsSkipped.includes(id)
                ? ritualProgress.supplementsSkipped
                : [...ritualProgress.supplementsSkipped, id],
              supplementsTaken: ritualProgress.supplementsTaken.filter(item => item !== id),
            })
            syncMorningEssentials(next)
          }}
          onConfirmAllSupplements={() => {
            const ids = dashboardPlus.supplements
              .map(item => item.id)
              .filter(id => !ritualProgress.supplementsSkipped.includes(id))
            const next = patchRitualProgress(ritualProgress, {
              supplementsTaken: [...new Set([...ritualProgress.supplementsTaken, ...ids])],
            })
            syncMorningEssentials(next)
          }}
          onShakeChoice={choice => {
            if (choice === 'taken') {
              updateEntry({ proteinShake: true }, 'morning_gate')
              const next = patchRitualProgress(ritualProgress, { shakeStatus: 'taken' })
              syncMorningEssentials(next, { shakeTaken: true })
              return
            }
            const next = patchRitualProgress(ritualProgress, { shakeStatus: choice === 'skipped' ? 'skipped' : 'later' })
            syncMorningEssentials(next, { shakeTaken: Boolean(entry.proteinShake) })
          }}
          onToggleDaily={id => {
            if (id.startsWith('anchor:')) toggleAnchor(Number(id.slice(7)))
            else if (isHabitKey(id) && !entry[id]) updateEntry({ [id]: true }, 'morning_gate')
            const next = patchRitualProgress(ritualProgress, {
              dailiesConfirmed: [...new Set([...ritualProgress.dailiesConfirmed, id])],
              dailiesSkipped: ritualProgress.dailiesSkipped.filter(item => item !== id),
            })
            syncMorningEssentials(next, { doneDailyIds: [id] })
          }}
          onSkipDaily={id => {
            const next = patchRitualProgress(ritualProgress, {
              dailiesSkipped: ritualProgress.dailiesSkipped.includes(id)
                ? ritualProgress.dailiesSkipped
                : [...ritualProgress.dailiesSkipped, id],
            })
            syncMorningEssentials(next)
          }}
          onGratitudeResult={(index, outcome) => {
            const confirmed = outcome === 'confirmed'
              ? [...new Set([...ritualProgress.gratitudeConfirmed, index])]
              : ritualProgress.gratitudeConfirmed
            const skippedLines = outcome === 'skipped'
              ? [...new Set([...ritualProgress.gratitudeSkipped, index])]
              : ritualProgress.gratitudeSkipped
            const lines = gratitudeStatements(settings.morningRitual.gratitudeText, personalGratitudeLines(lifeOs.state.knowledge.map(item => ({
              id: item.id,
              title: item.title,
              content: item.content,
              tags: item.tags,
            }))))
            const next = patchRitualProgress(ritualProgress, {
              gratitudeConfirmed: confirmed,
              gratitudeSkipped: skippedLines,
              gratitudeIndex: index + 1,
            })
            if (index + 1 < lines.length) {
              setRitualProgress(next)
              return
            }
            if (skippedLines.length === 0) {
              if (!entry.gratitudeDone) {
                const time = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' }).format(new Date())
                const line = `${time} — Dankbarkeit gesprochen`
                updateEntry({
                  gratitudeDone: true,
                  journalText: entry.journalText ? `${entry.journalText}\n${line}` : line,
                }, 'morning_gate')
              }
              settleMorningStep(next, 'gratitude', 'done', { gratitudeDone: true })
              return
            }
            settleMorningStep(next, 'gratitude', 'skipped')
          }}
          onConfirmCommitment={text => {
            const resolved = text?.trim()
              ? { text: text.trim(), documentId: undefined, imported: false }
              : resolveCommitment({
                configuredText: settings.morningRitual.commitmentText,
                linkedDocumentId: settings.morningRitual.commitmentDocumentId,
                documents: lifeOs.state.knowledge.map(item => ({
                  id: item.id,
                  title: item.title,
                  content: item.content,
                  tags: item.tags,
                })),
              })
            const next = patchRitualProgress(ritualProgress, {
              commitment: {
                confirmedAt: new Date().toISOString(),
                text: resolved.text,
                fingerprint: commitmentFingerprint(resolved.text),
                ...(resolved.documentId ? { documentId: resolved.documentId } : {}),
              },
            })
            settleMorningStep(next, 'commitment', 'done')
          }}
          onEditCommitment={text => {
            setSettings(current => ({
              ...current,
              morningRitual: { ...current.morningRitual, commitmentText: text.slice(0, 800) },
            }))
          }}
          onConfirmWeight={(kg, mode) => {
            const measurements = loadBodyMeasurements()
            const todayWeight = selectTodayWeight({ date: today, entry, measurements })
            if (mode === 'import' && todayWeight && Math.abs(todayWeight.value - kg) < 0.05) {
              if (Math.abs(entry.weightKg - kg) > 0.05) {
                updateEntry({ weightKg: kg, weightMeasuredAt: todayWeight.measuredAt }, 'morning_gate')
              }
              return true
            }
            const measuredAt = new Date().toISOString()
            const saved = saveBodyMeasurements(upsertManualDayWeight(measurements, today, kg, measuredAt))
            if (!saved) {
              showToast('Gewicht konnte nicht gespeichert werden.')
              return false
            }
            setBodyMeasurementTick(value => value + 1)
            updateEntry({ weightKg: kg, weightMeasuredAt: measuredAt }, 'morning_gate', {
              toastMessage: `Gewicht gespeichert: ${kg} kg`,
            })
            appendDailyEvent(createRitualStepEvent({
              date: today,
              stepId: 'weight',
              status: 'updated',
              details: { weightKg: kg },
            }))
            return true
          }}
          onCompleteWeight={() => settleMorningStep(ritualProgress, 'weight', 'done')}
          onSetColdSeconds={seconds => {
            const duration = Math.min(600, Math.max(30, Math.round(seconds)))
            setSettings(current => ({
              ...current,
              morningRitual: { ...current.morningRitual, coldSeconds: duration },
            }))
            setRitualProgress(patchRitualProgress(ritualProgress, { coldTimer: createTimerState(duration) }))
          }}
          onColdTimer={timer => {
            setRitualProgress(patchRitualProgress(ritualProgress, { coldTimer: timer }))
          }}
          onConfirmColdShower={() => {
            updateEntry({ coldShower: true }, 'morning_gate')
            settleMorningStep(ritualProgress, 'coldShower', 'done', { coldShowerDone: true })
          }}
          onConfirmWinner={() => {
            updateEntry({ winnerModeDone: true }, 'morning_gate')
            settleMorningStep(ritualProgress, 'winnerPose', 'done', { winnerModeDone: true })
          }}
          onPickEnergy={energy => {
            updateEntry({ energyLevel: energy }, 'morning_gate')
            settleMorningStep(ritualProgress, 'energy', 'done', { energySet: true })
          }}
          onCompleteTimer={() => {
            settleMorningStep(ritualProgress, 'prayer', 'done')
            if (!gatePreview) navigateTo('today')
          }}
          onSetPushups={value => {
            setRitualProgress(current => {
              const next = { ...current, pushups: value }
              saveMorningRitualProgress(next)
              return next
            })
          }}
          onSetKo={value => {
            setRitualProgress(current => {
              const next = { ...current, ko: value }
              saveMorningRitualProgress(next)
              return next
            })
          }}
          onToggleSelfcare={id => {
            setRitualProgress(current => {
              const checked = current.selfcareChecked.includes(id)
                ? current.selfcareChecked.filter(item => item !== id)
                : [...current.selfcareChecked, id]
              const next = { ...current, selfcareChecked: checked }
              saveMorningRitualProgress(next)
              return next
            })
          }}
          onCompleteStep={step => {
            if (step === 'workout') updateEntry({ pushupsDone: true }, 'morning_gate')
            if (step === 'letsGo') showToast('LETS GO — ready.')
            settleMorningStep(ritualProgress, step, 'done', step === 'workout' ? { pushupsDone: true } : undefined)
          }}
          onSkipStep={step => settleMorningStep(ritualProgress, step, 'skipped')}
          onBack={() => {
            if (gatePreview) {
              setPreviewIndex(value => Math.max(0, value - 1))
              return
            }
            const index = ritualStep ? ritualSteps.indexOf(ritualStep) : -1
            if (index > 0) setReviewStep(ritualSteps[index - 1])
          }}
          canBack={(gatePreview ? previewIndex : (ritualStep ? ritualSteps.indexOf(ritualStep) : 0)) > 0}
          onExit={() => {
            setGatePreview(false)
            setGateBypass(true)
            setGateFinale(false)
            setReviewStep(null)
          }}
          onOpenSettings={() => setSettingsOpen(true)}
          onClosePreview={gatePreview ? () => { setGatePreview(false); setGateBypass(true) } : undefined}
          onStartDay={() => {
            setGateFinale(false)
            setGatePreview(false)
            setGateBypass(true)
            setReviewStep(null)
            navigateTo('today')
          }}
          onSkipToday={() => {
            saveMorningGateSkip(today)
            setGateSkipped(true)
            setGateFinale(false)
            setGatePreview(false)
            setReviewStep(null)
            showToast('Morgen-Ritual für heute ausgesetzt.')
          }}
          onReopenStep={id => {
            setRitualProgress(reopenRitualStep(ritualProgress, id))
            setReviewStep(id)
            setGateFinale(false)
            setGateBypass(false)
          }}
        />
      )}

      {eveningGateOpen && (
        <EveningGate
          xpMessage={toast?.isXP ? toast.message : undefined}
          initialState={entry.eveningGate}
          date={entry.date}
          inactive={privateNotesOpen}
          onPersist={state => updateEntry({
            eveningGate: state,
            ...(state.done.includes('breathing') ? { breathingDone: true } : {}),
          }, 'evening_gate')}
          onCaptureMemo={text => commitLifeOsCapture({ raw: text, classifyAs: 'note' }, false)}
          onOpenPrivateNotes={openPrivateNotes}
          onFinish={state => {
            updateEntry({
              eveningGate: state,
              breathingDone: true,
              dayClosedAt: state.completedAt ?? new Date().toISOString(),
            }, 'evening_gate', {
              toastMessage: 'Tag abgeschlossen · No Screen.',
            })
            setEveningGateOpen(false)
          }}
          onClose={() => setEveningGateOpen(false)}
        />
      )}

      {privateNotesOpen && (
        <PrivateNotesSheet
          initialText={privateNotePreset}
          onSaved={() => {
            const afterSave = privateNoteSavedRef.current
            privateNoteSavedRef.current = null
            setPrivateNotePreset('')
            afterSave?.()
            void pushDeviceSync().catch(() => undefined)
            showToast('Privater Bereich verschlüsselt aktualisiert.')
          }}
          onClose={() => {
            setPrivateNotesOpen(false)
            setPrivateNotePreset('')
            privateNoteSavedRef.current = null
          }}
        />
      )}

      {splashPhase !== 'done' && (
        <div
          className={splashPhase === 'leaving' ? 'splash-screen is-leaving' : 'splash-screen'}
          role="presentation"
          aria-hidden="true"
          onClick={dismissSplash}
        >
          <div className="splash-screen__orbs">
            <span className="splash-screen__orb splash-screen__orb--one" />
            <span className="splash-screen__orb splash-screen__orb--two" />
            <span className="splash-screen__orb splash-screen__orb--three" />
          </div>
          <div className="splash-screen__content">
            <div className="brand__mark splash-screen__mark"><span /></div>
            <strong className="splash-screen__title">Life OS</strong>
            <p className="splash-screen__greeting">
              {greeting()}{settings.name.trim() ? `, ${settings.name.trim()}` : ''}.
            </p>
            <span className="splash-screen__date">{formatLongDate(today)}</span>
            <div className="splash-screen__loader"><span /></div>
          </div>
        </div>
      )}
    </div>
  )
}

type QuickNoteState = { text: string; updatedAt: string | null }

function loadQuickNote(): QuickNoteState {
  try {
    const stored = JSON.parse(localStorage.getItem(QUICK_NOTE_KEY) ?? 'null') as Partial<QuickNoteState> | null
    if (!stored || typeof stored.text !== 'string') return { text: '', updatedAt: null }
    return {
      text: stored.text.slice(0, 600),
      updatedAt: typeof stored.updatedAt === 'string' ? stored.updatedAt : null,
    }
  } catch {
    return { text: '', updatedAt: null }
  }
}

function DashboardPlusView({
  searchTask,
  dashboard,
  onChange,
  onBackToToday,
  today,
  liveOverview,
  liveStats,
  layout,
  capacity,
  onCapacityMove,
  medisRemindersEnabled,
  onOpenSettings,
  onOpenProject,
  onOpenGoal,
  showToast,
  section,
  onSectionChange,
  onQuickAction,
}: {
  searchTask?: { id: string } | null
  dashboard: DashboardPlusState
  onChange: Dispatch<SetStateAction<DashboardPlusState>>
  onBackToToday: () => void
  today: string
  liveOverview: ReturnType<typeof deriveLaborOverview>
  liveStats: ReturnType<typeof deriveLaborStats>
  layout: DashboardPlusLayout
  capacity: CapacityAssessment & ReturnType<typeof suggestCapacityMoves>
  onCapacityMove: (move: CapacityMove) => void
  medisRemindersEnabled: boolean
  onOpenSettings: () => void
  onOpenProject?: (id: string) => void
  onOpenGoal?: (id: string) => void
  showToast: (message: string) => void
  section: LabDataSection
  onSectionChange: (section: LabDataSection) => void
  onQuickAction: (action: LabDataQuickAction) => void
}) {
  const [headerCollapsed, setHeaderCollapsed] = useState(false)
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const activeSection = section

  const tabsToRender = useMemo(() => {
    const visible = layout.order
      .filter(id => !layout.hidden.includes(id))
      .map(id => DASHBOARD_PLUS_TABS.find(tab => tab.id === id))
      .filter((tab): tab is (typeof DASHBOARD_PLUS_TABS)[number] => Boolean(tab))
    return visible.length > 0 ? visible : [...DASHBOARD_PLUS_TABS]
  }, [layout])

  const currentSection = tabsToRender.some(tab => tab.id === activeSection)
    ? activeSection
    : tabsToRender[0].id

  useEffect(() => {
    if (tabsToRender.some(tab => tab.id === section)) return
    onSectionChange(tabsToRender[0].id)
  }, [section, tabsToRender, onSectionChange])

  const setActiveSection = (next: DashboardPlusSection) => {
    onSectionChange(next)
  }
  const [activeBoardId, setActiveBoardId] = useState(dashboard.boards[0]?.id ?? 'personal')
  const [activeListId, setActiveListId] = useState(dashboard.lists[0]?.id ?? 'pack')
  const [searchQuery, setSearchQuery] = useState('')
  const [todoAreaFilter, setTodoAreaFilter] = useState<AreaFilter>('all')
  const [groupTodosByArea, setGroupTodosByArea] = useState(false)
  const [goalAreaFilter, setGoalAreaFilter] = useState<AreaFilter>('all')
  const [taskMenu, setTaskMenu] = useState<{
    x: number
    y: number
    kind: 'focus' | 'board'
    index: number
    title: string
  } | null>(null)
  const openFocusTodos = dashboard.focusTodos.filter(task => !task.done).length
  const lowStockCount = dashboard.supplements.filter(item => item.dailyUse > 0 && item.stock <= item.dailyUse * 7).length
  const hints = smartLaborHints({
    openTodos: openFocusTodos,
    lowStockCount,
  })
  const searchHits = useMemo(() => searchLabor({
    query: searchQuery,
    focusTodos: dashboard.focusTodos,
    boards: dashboard.boards,
    shopping: dashboard.shopping.items,
    lists: dashboard.lists,
    supplements: dashboard.supplements,
    medications: dashboard.medications,
    goals: dashboard.goals,
    bills: [...dashboard.finances.recurring, ...dashboard.finances.openBills],
  }), [searchQuery, dashboard])
  const laborSearching = searchQuery.trim().length > 0
  const focusedSearchTask = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!searchTask || currentSection !== 'todos') return
    setSearchQuery('')
    setTodoAreaFilter('all')
  }, [searchTask, currentSection])

  useEffect(() => {
    if (!searchTask || currentSection !== 'todos' || laborSearching || todoAreaFilter !== 'all') return
    focusedSearchTask.current?.scrollIntoView({ block: 'center', behavior: 'auto' })
    focusedSearchTask.current?.focus({ preventScroll: true })
  }, [searchTask, currentSection, laborSearching, todoAreaFilter])

  useEffect(() => {
    if (!dashboard.boards.some(board => board.id === activeBoardId)) {
      setActiveBoardId(dashboard.boards[0]?.id ?? 'personal')
    }
  }, [activeBoardId, dashboard.boards])

  useEffect(() => {
    if (!dashboard.lists.some(list => list.id === activeListId)) {
      setActiveListId(dashboard.lists[0]?.id ?? 'pack')
    }
  }, [activeListId, dashboard.lists])

  const activeBoard = dashboard.boards.find(board => board.id === activeBoardId) ?? dashboard.boards[0]
  const activeList = dashboard.lists.find(list => list.id === activeListId) ?? dashboard.lists[0]
  const financeSummary = useMemo(() => deriveFinanceSummary(dashboard.finances), [dashboard.finances])
  const formatMoney = (value: number) => value.toLocaleString('de-DE', { maximumFractionDigits: 2, minimumFractionDigits: 0 })

  const updateFocusTask = (index: number, patch: Partial<DashboardPlusTask>) => {
    onChange(current => ({
      ...current,
      focusTodos: current.focusTodos.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)),
    }))
  }

  const removeFocusTask = (index: number) => {
    onChange(current => ({
      ...current,
      focusTodos: current.focusTodos.filter((_, itemIndex) => itemIndex !== index),
    }))
  }

  const moveFocusToBoard = (index: number) => {
    onChange(current => {
      const task = current.focusTodos[index]
      if (!task) return current
      return {
        ...current,
        focusTodos: current.focusTodos.filter((_, itemIndex) => itemIndex !== index),
        boards: syncBoardCounts(current.boards.map(board => (
          board.id === activeBoardId
            ? { ...board, tasks: [...board.tasks, task] }
            : board
        ))),
      }
    })
  }

  const moveBoardToFocus = (boardId: string, index: number) => {
    onChange(current => {
      const board = current.boards.find(item => item.id === boardId)
      const task = board?.tasks[index]
      if (!task) return current
      return {
        ...current,
        focusTodos: [...current.focusTodos, task],
        boards: syncBoardCounts(current.boards.map(item => (
          item.id === boardId
            ? { ...item, tasks: item.tasks.filter((_, itemIndex) => itemIndex !== index) }
            : item
        ))),
      }
    })
  }

  const updateSupplement = (index: number, patch: Partial<DashboardPlusSupplement>) => {
    onChange(current => ({
      ...current,
      supplements: current.supplements.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)),
    }))
  }

  const removeSupplement = (index: number) => {
    onChange(current => ({
      ...current,
      supplements: current.supplements.filter((_, itemIndex) => itemIndex !== index),
    }))
  }

  const updateMedication = (index: number, patch: Partial<DashboardPlusMedication>) => {
    onChange(current => ({
      ...current,
      medications: current.medications.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)),
    }))
  }

  const removeMedication = (index: number) => {
    onChange(current => ({
      ...current,
      medications: current.medications.filter((_, itemIndex) => itemIndex !== index),
    }))
  }

  const updateGoal = (index: number, patch: Partial<DashboardPlusGoal>) => {
    onChange(current => ({
      ...current,
      goals: current.goals.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)),
    }))
  }

  const removeGoal = (index: number) => {
    onChange(current => ({
      ...current,
      goals: current.goals.filter((_, itemIndex) => itemIndex !== index),
    }))
  }

  const updateBoard = (boardId: string, patch: Partial<DashboardPlusBoard>) => {
    onChange(current => ({
      ...current,
      boards: current.boards.map(board => (board.id === boardId ? { ...board, ...patch } : board)),
    }))
  }

  const updateBoardTask = (boardId: string, taskIndex: number, patch: Partial<DashboardPlusTask>) => {
    onChange(current => ({
      ...current,
      boards: syncBoardCounts(current.boards.map(board => (
        board.id === boardId
          ? { ...board, tasks: board.tasks.map((task, itemIndex) => (itemIndex === taskIndex ? { ...task, ...patch } : task)) }
          : board
      ))),
    }))
  }

  const removeBoardTask = (boardId: string, taskIndex: number) => {
    onChange(current => ({
      ...current,
      boards: syncBoardCounts(current.boards.map(board => (
        board.id === boardId
          ? { ...board, tasks: board.tasks.filter((_, itemIndex) => itemIndex !== taskIndex) }
          : board
      ))),
    }))
  }

  const updateShoppingItem = (index: number, patch: Partial<DashboardPlusShoppingItem>) => {
    onChange(current => ({
      ...current,
      shopping: {
        ...current.shopping,
        items: current.shopping.items.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)),
      },
    }))
  }

  const addSupplementToShopping = (item: DashboardPlusSupplement) => {
    const name = item.name.trim() || 'Nachbestellen'
    let added = true
    onChange(current => {
      const exists = current.shopping.items.some(row =>
        !row.done && row.name.trim().toLowerCase() === name.toLowerCase(),
      )
      if (exists) {
        added = false
        return current
      }
      return {
        ...current,
        shopping: {
          ...current.shopping,
          items: [
            ...current.shopping.items,
            {
              id: crypto.randomUUID(),
              icon: 'pill',
              name,
              note: 'Aus Beständen · knapp',
              price: 0,
              done: false,
              lowStock: true,
            },
          ],
        },
      }
    })
    setActiveSection('shopping')
    showToast(added ? `${name} auf die Kaufliste.` : `${name} ist schon auf der Kaufliste.`)
  }

  const removeShoppingItem = (index: number) => {
    onChange(current => ({
      ...current,
      shopping: {
        ...current.shopping,
        items: current.shopping.items.filter((_, itemIndex) => itemIndex !== index),
      },
    }))
  }

  const updateList = (listId: string, patch: Partial<Pick<DashboardPlusList, 'title' | 'kind'>>) => {
    onChange(current => ({
      ...current,
      lists: current.lists.map(list => (list.id === listId ? { ...list, ...patch } : list)),
    }))
  }

  const removeList = (listId: string) => {
    onChange(current => ({
      ...current,
      lists: current.lists.filter(list => list.id !== listId),
    }))
  }

  const updateListItem = (listId: string, index: number, patch: Partial<DashboardPlusListItem>) => {
    onChange(current => ({
      ...current,
      lists: current.lists.map(list => (
        list.id === listId
          ? { ...list, items: list.items.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)) }
          : list
      )),
    }))
  }

  const addListItem = (listId: string) => {
    onChange(current => ({
      ...current,
      lists: current.lists.map(list => (
        list.id === listId
          ? { ...list, items: [...list.items, { id: crypto.randomUUID(), title: 'Neuer Eintrag', note: '', done: false }] }
          : list
      )),
    }))
  }

  const removeListItem = (listId: string, index: number) => {
    onChange(current => ({
      ...current,
      lists: current.lists.map(list => (
        list.id === listId
          ? { ...list, items: list.items.filter((_, itemIndex) => itemIndex !== index) }
          : list
      )),
    }))
  }

  const updateRecurringBill = (index: number, patch: Partial<DashboardPlusBill>) => {
    onChange(current => ({
      ...current,
      finances: {
        ...current.finances,
        recurring: current.finances.recurring.map((bill, billIndex) => (billIndex === index ? { ...bill, ...patch } : bill)),
      },
    }))
  }

  const updateOpenBill = (index: number, patch: Partial<DashboardPlusBill>) => {
    onChange(current => ({
      ...current,
      finances: {
        ...current.finances,
        openBills: current.finances.openBills.map((bill, billIndex) => (billIndex === index ? { ...bill, ...patch } : bill)),
      },
    }))
  }

  const removeRecurringBill = (index: number) => {
    onChange(current => ({
      ...current,
      finances: {
        ...current.finances,
        recurring: current.finances.recurring.filter((_, billIndex) => billIndex !== index),
      },
    }))
  }

  const removeOpenBill = (index: number) => {
    onChange(current => ({
      ...current,
      finances: {
        ...current.finances,
        openBills: current.finances.openBills.filter((_, billIndex) => billIndex !== index),
      },
    }))
  }

  const renderBillRow = (
    bill: DashboardPlusBill,
    index: number,
    onPatch: (index: number, patch: Partial<DashboardPlusBill>) => void,
    onRemove: (index: number) => void,
  ) => (
    <div
      className={`finance-bill-row is-${bill.status}`}
      key={bill.id}
    >
      <span className="finance-bill-row__dot" style={{ background: bill.color }} aria-hidden="true" />
      <div className="finance-bill-row__main">
        <input
          className="dashboard-plus-input dashboard-plus-input--title dashboard-plus-input--ghost"
          value={bill.name}
          onChange={event => onPatch(index, { name: event.target.value })}
          aria-label="Name"
          placeholder="Name"
        />
        <div className="finance-bill-row__meta">
          <input
            className="dashboard-plus-input dashboard-plus-input--ghost finance-bill-row__due"
            type={parseBillDueDate(bill.due) ? 'date' : 'text'}
            value={bill.due}
            onChange={event => onPatch(index, { due: event.target.value })}
            aria-label="Fällig"
            placeholder="Fällig"
          />
          <input
            className="dashboard-plus-input dashboard-plus-input--ghost"
            value={bill.subtitle}
            onChange={event => onPatch(index, { subtitle: event.target.value })}
            aria-label="Notiz"
            placeholder="Notiz"
          />
        </div>
      </div>
      <label className="finance-bill-row__amount">
        <span aria-hidden="true">€</span>
        <input
          type="number"
          min="0"
          step="0.01"
          value={bill.amount || ''}
          onChange={event => onPatch(index, { amount: Number(event.target.value) || 0 })}
          aria-label="Betrag"
          placeholder="0"
        />
      </label>
      <button
        type="button"
        className={`finance-bill-row__status is-${bill.status}`}
        onClick={() => onPatch(index, { status: cycleBillStatus(bill.status) })}
        aria-label={`Status: ${billStatusLabel(bill.status)}`}
      >
        {billStatusLabel(bill.status)}
      </button>
      <button
        type="button"
        className="icon-button"
        onClick={() => onRemove(index)}
        aria-label="Löschen"
      >
        <Trash2 size={15} />
      </button>
    </div>
  )

  const sectionContextCounts: Partial<Record<LabDataSection, string | number>> = {
    todos: `${openFocusTodos} offen`,
    shopping: `${dashboard.shopping.items.filter(item => !item.done).length} offen`,
    medications: `${dashboard.medications.filter(item => !isMedicationTakenToday(item, today)).length} offen`,
    stock: lowStockCount > 0 ? `${lowStockCount} niedrig` : 'ok',
    goals: `${dashboard.goals.length}`,
    lists: `${dashboard.lists.length}`,
    finance: financeSummary.openCount > 0 ? `${financeSummary.openCount} offen` : 'ok',
    stats: 'Woche',
    overview: liveOverview.dateLabel,
  }

  return (
    <div
      className="view-stack dashboard-plus-view"
      ref={scrollRef}
      onScroll={event => {
        setHeaderCollapsed(event.currentTarget.scrollTop > 28)
      }}
    >
      <LabDataMobileChrome
        section={currentSection}
        contextLine={contextLineForSection(currentSection, sectionContextCounts)}
        onSectionChange={setActiveSection}
        searchOpen={mobileSearchOpen}
        onSearchToggle={() => {
          setMobileSearchOpen(current => {
            const next = !current
            if (!next) setSearchQuery('')
            return next
          })
        }}
        onOpenSettings={onOpenSettings}
        onQuickAction={onQuickAction}
        collapsed={headerCollapsed}
      />
      <div className="labor-shell">
        <nav className="labor-nav labor-nav--desktop" role="tablist" aria-label="Lab-Daten">
          {tabsToRender.map(tab => {
            const Icon = tab.icon
            const active = currentSection === tab.id
            return (
              <button
                type="button"
                key={tab.id}
                id={`labor-cat-${tab.id}`}
                role="tab"
                aria-selected={active}
                className={active ? 'labor-nav-item is-active' : 'labor-nav-item'}
                onClick={() => setActiveSection(tab.id)}
              >
                <Icon size={16} aria-hidden="true" />
                <span>
                  <strong>{tab.label}</strong>
                  <small>{tab.hint}</small>
                </span>
              </button>
            )
          })}
        </nav>

        <div className="labor-body" role="tabpanel" aria-labelledby={`labor-cat-${currentSection}`}>
          <div className={mobileSearchOpen ? 'labor-toolbar is-search-open' : 'labor-toolbar'}>
            <label className="labor-search">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={event => setSearchQuery(event.target.value)}
                placeholder="Suche in Todos, Listen, Medis…"
                aria-label="Lab durchsuchen"
              />
            </label>
            <div className="labor-toolbar__actions">
              <button type="button" className="secondary-button" onClick={onBackToToday}>
                <ChevronLeft size={16} /> Tageskern
              </button>
              <button type="button" className="secondary-button" onClick={onOpenSettings}>
                <LayoutGrid size={16} /> Reiter
              </button>
            </div>
          </div>

          {searchQuery.trim() && (
            <section className="card labor-search-results">
              <SectionTitle eyebrow="Suche" title={`${searchHits.length} Treffer`} />
              {searchHits.length === 0 ? (
                <p className="field-hint">Nichts gefunden.</p>
              ) : (
                <div className="labor-search-list">
                  {searchHits.map(hit => (
                    <button
                      type="button"
                      key={`${hit.section}-${hit.id}`}
                      className="labor-search-hit"
                      onClick={() => {
                        setActiveSection(hit.section)
                        if (hit.boardId) setActiveBoardId(hit.boardId)
                        if (hit.listId) setActiveListId(hit.listId)
                        setSearchQuery('')
                      }}
                    >
                      <strong>{hit.title}</strong>
                      <span>{hit.source}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

      {!laborSearching && currentSection === 'overview' && (
        <section className="card dashboard-plus-hero">
          <div className="dashboard-plus-hero__meta">
            <div>
              <span className="eyebrow">Heute</span>
              <h2>{liveOverview.dateLabel}</h2>
            </div>
            <ProgressRing value={liveOverview.score} size={86} />
          </div>
          <div className="dashboard-plus-hero__stats">
            <div className="kpi-card dashboard-plus-metric">
              <span>Habits</span>
              <strong>{liveOverview.habits}/{liveOverview.habitsTotal || 0}</strong>
            </div>
            <div className="kpi-card dashboard-plus-metric">
              <span>Anker</span>
              <strong>{liveOverview.todos}/{liveOverview.todosTotal || 0}</strong>
            </div>
            <div className="kpi-card dashboard-plus-metric">
              <span>Boards</span>
              <strong>{liveOverview.projects}</strong>
            </div>
          </div>
          {hints.length > 0 && (
            <div className="labor-hints">
              {hints.map(hint => (
                <p key={hint}>{hint}</p>
              ))}
            </div>
          )}
        </section>
      )}

      {!laborSearching && currentSection === 'todos' && (
      <div className="dashboard-plus-grid">
        <section className="dashboard-plus-card--wide"><CapacityPanel result={capacity} onSettings={onOpenSettings} onMove={onCapacityMove} /></section>
        <section className="card dashboard-plus-card dashboard-plus-card--wide">
          <SectionTitle
            eyebrow="Todos"
            title="Fokus"
            action={<button type="button" className="small-button labor-inline-create" onClick={() => onQuickAction('capture-task')}><Plus size={14} /> Aufgabe</button>}
          />
          <LifeAreaFilter value={todoAreaFilter} onChange={setTodoAreaFilter} />
          <label className="life-area-group-toggle">
            <input type="checkbox" checked={groupTodosByArea} onChange={event => setGroupTodosByArea(event.target.checked)} />
            <span>Nach Bereich gruppieren</span>
          </label>
          <div className="editable-task-list">
            {(() => {
              const rows = dashboard.focusTodos
                .map((task, index) => ({ task, index }))
                .filter(({ task }) => matchesAreaFilter(resolveDashboardTaskArea(task, undefined, dashboard.goals), todoAreaFilter))
              const groups = groupTodosByArea
                ? groupByResolvedArea(rows, row => resolveDashboardTaskArea(row.task, undefined, dashboard.goals).key)
                : [{ key: 'all' as const, label: '', items: rows }]
              return groups.map(group => (
                <div key={group.key} className="life-area-group">
                  {group.label && <span className="eyebrow">{group.label}</span>}
                  {group.items.map(({ task, index }) => (
              <SwipeableRow
                key={task.id}
                leftLabel={task.done ? 'Offen' : 'Erledigt'}
                rightLabel="Zum Board"
                onSwipeLeft={() => updateFocusTask(index, { done: !task.done })}
                onSwipeRight={() => moveFocusToBoard(index)}
                onLongPress={point => setTaskMenu({ x: point.x, y: point.y, kind: 'focus', index, title: task.title })}
              >
                <div className={task.done ? 'editable-task is-done' : 'editable-task'}
                  ref={searchTask?.id === task.id ? focusedSearchTask : undefined}
                  tabIndex={searchTask?.id === task.id ? -1 : undefined}
                  data-search-target={searchTask?.id === task.id ? 'true' : undefined}>
                  <button
                    type="button"
                    className="task-check"
                    onClick={() => updateFocusTask(index, { done: !task.done })}
                    aria-pressed={task.done}
                  >
                    {task.done ? <Check size={17} /> : <Circle size={17} />}
                  </button>
                  <div className="editable-task__content dashboard-plus-editable-content">
                    <input
                      className="dashboard-plus-input dashboard-plus-input--title"
                      value={task.title}
                      onChange={event => updateFocusTask(index, { title: event.target.value })}
                      aria-label="Aufgabe"
                    />
                    <div className="dashboard-plus-inline-row">
                      <input
                        className="dashboard-plus-input"
                        value={task.tag}
                        onChange={event => updateFocusTask(index, { tag: event.target.value })}
                        placeholder="Tag"
                        aria-label="Tag"
                      />
                      <input
                        className="dashboard-plus-input"
                        value={task.time}
                        onChange={event => updateFocusTask(index, { time: event.target.value })}
                        placeholder="Datum / HH:MM"
                        aria-label="Planzeit (YYYY-MM-DD HH:MM oder HH:MM für heute)"
                      />
                      <LifeAreaSelect compact value={task.lifeArea} onChange={lifeArea => updateFocusTask(index, { lifeArea })} />
                    </div>
                    <TaskDurationField task={task} onChange={plannedMinutes => updateFocusTask(index, { plannedMinutes })} />
                  </div>
                  <div className="editable-task__actions">
                    <PriorityBadge priority={task.priority} onCycle={() => updateFocusTask(index, { priority: nextPriority(task.priority) })} />
                    <button type="button" className="icon-button" onClick={() => removeFocusTask(index)} aria-label="Löschen">
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </SwipeableRow>
                  ))}
                </div>
              ))
            })()}
          </div>
        </section>

        <section className="card dashboard-plus-card dashboard-plus-card--wide">
          <SectionTitle
            eyebrow="Projekte"
            title="Boards"
            action={activeBoard && onOpenProject ? (
              <button type="button" className="small-button" onClick={() => onOpenProject(activeBoard.id)}>Öffnen</button>
            ) : undefined}
          />
          <div className="project-tabs dashboard-plus-tabs">
            {dashboard.boards.map(board => (
              <button
                type="button"
                key={board.id}
                className={board.id === activeBoardId ? 'project-tab active' : 'project-tab'}
                onClick={() => setActiveBoardId(board.id)}
              >
                {board.label} <span className="tab-count">{board.count}</span>
              </button>
            ))}
          </div>
          {activeBoard && (() => {
            const doneCount = activeBoard.tasks.filter(task => task.done).length
            const totalCount = activeBoard.tasks.length
            const percent = totalCount ? Math.round((doneCount / totalCount) * 100) : 0
            return (
            <>
              <div className="progress-ring-wrap dashboard-plus-board-summary">
                <div>
                  <div className="prog-label">Heute erledigt</div>
                  <div className="prog-sub">{doneCount} von {totalCount} Aufgaben</div>
                  {percent >= 80 && totalCount > 0 && (
                    <span className="status-chip status-chip--good"><span className="status-chip__dot" />Fast geschafft</span>
                  )}
                  <LifeAreaMark
                    area={resolveLifeArea({
                      explicit: activeBoard.lifeArea,
                      goal: dashboard.goals.find(item => item.id === activeBoard.goalId),
                    }).key}
                    inherited={!activeBoard.lifeArea && Boolean(dashboard.goals.find(item => item.id === activeBoard.goalId)?.lifeArea)}
                  />
                </div>
                <div className="prog-num">{percent}%</div>
              </div>
              <LifeAreaSelect
                compact
                value={activeBoard.lifeArea}
                inherited={dashboard.goals.find(item => item.id === activeBoard.goalId)?.lifeArea}
                onChange={lifeArea => updateBoard(activeBoard.id, { lifeArea })}
              />
              <div className="editable-task-list">
                {activeBoard.tasks
                  .map((task, index) => ({ task, index }))
                  .filter(({ task }) => matchesAreaFilter(resolveDashboardTaskArea(task, activeBoard, dashboard.goals), todoAreaFilter))
                  .map(({ task, index }) => {
                    const resolved = resolveDashboardTaskArea(task, activeBoard, dashboard.goals)
                    return (
                  <SwipeableRow
                    key={task.id}
                    leftLabel={task.done ? 'Offen' : 'Erledigt'}
                    rightLabel="Zum Fokus"
                    onSwipeLeft={() => updateBoardTask(activeBoard.id, index, { done: !task.done })}
                    onSwipeRight={() => moveBoardToFocus(activeBoard.id, index)}
                    onLongPress={point => setTaskMenu({ x: point.x, y: point.y, kind: 'board', index, title: task.title })}
                  >
                    <div className={task.done ? 'editable-task is-done' : 'editable-task'}>
                      <button type="button" className="task-check" onClick={() => updateBoardTask(activeBoard.id, index, { done: !task.done })} aria-pressed={task.done}>
                        {task.done ? <Check size={17} /> : <Circle size={17} />}
                      </button>
                      <div className="editable-task__content dashboard-plus-editable-content">
                        <input className="dashboard-plus-input dashboard-plus-input--title" value={task.title} onChange={event => updateBoardTask(activeBoard.id, index, { title: event.target.value })} aria-label="Board Aufgabe" />
                        <div className="dashboard-plus-inline-row">
                          <input className="dashboard-plus-input" value={task.tag} onChange={event => updateBoardTask(activeBoard.id, index, { tag: event.target.value })} placeholder="Tag" />
                          <input className="dashboard-plus-input" value={task.time} onChange={event => updateBoardTask(activeBoard.id, index, { time: event.target.value })} placeholder="Datum / HH:MM" aria-label="Planzeit (YYYY-MM-DD HH:MM oder HH:MM für heute)" />
                          <LifeAreaSelect
                            compact
                            value={task.lifeArea}
                            inherited={resolved.source === 'explicit' ? undefined : resolved.key}
                            onChange={lifeArea => updateBoardTask(activeBoard.id, index, { lifeArea })}
                          />
                        </div>
                        <TaskDurationField task={task} onChange={plannedMinutes => updateBoardTask(activeBoard.id, index, { plannedMinutes })} />
                      </div>
                      <div className="editable-task__actions">
                        <PriorityBadge priority={task.priority} onCycle={() => updateBoardTask(activeBoard.id, index, { priority: nextPriority(task.priority) })} />
                        <button type="button" className="icon-button" onClick={() => removeBoardTask(activeBoard.id, index)} aria-label="Löschen">
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </SwipeableRow>
                    )
                  })}
              </div>
              <button type="button" className="secondary-button secondary-button--full labor-inline-create" onClick={() => onQuickAction('capture-task')}>
                <Plus size={15} /> Aufgabe hinzufügen
              </button>
            </>
            )
          })()}
        </section>
      </div>
      )}

      {!laborSearching && currentSection === 'lists' && (
      <div className="dashboard-plus-grid">
        <section className="card dashboard-plus-card dashboard-plus-card--wide">
          <SectionTitle
            eyebrow="Listen"
            title={activeList?.title || 'Listen'}
            action={(
              <button type="button" className="small-button" onClick={() => onQuickAction('capture-list')}>
                <Plus size={14} /> Liste
              </button>
            )}
          />
          <div className="project-tabs dashboard-plus-tabs">
            {dashboard.lists.map(list => (
              <button
                type="button"
                key={list.id}
                className={list.id === activeListId ? 'project-tab active' : 'project-tab'}
                onClick={() => setActiveListId(list.id)}
              >
                {list.title} <span className="tab-count">{list.items.filter(item => !item.done).length}</span>
              </button>
            ))}
          </div>
          {activeList && (
            <>
              <div className="dashboard-plus-inline-row" style={{ marginBottom: 12 }}>
                <input
                  className="dashboard-plus-input dashboard-plus-input--title"
                  value={activeList.title}
                  onChange={event => updateList(activeList.id, { title: event.target.value })}
                  aria-label="Listenname"
                />
                <select
                  className="dashboard-plus-input"
                  value={activeList.kind}
                  onChange={event => updateList(activeList.id, { kind: event.target.value as DashboardPlusListKind })}
                  aria-label="Listentyp"
                >
                  {(Object.keys(LIST_KIND_LABELS) as DashboardPlusListKind[]).map(kind => (
                    <option key={kind} value={kind}>{LIST_KIND_LABELS[kind]}</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => removeList(activeList.id)}
                  aria-label="Liste löschen"
                  disabled={dashboard.lists.length <= 1}
                >
                  <Trash2 size={15} />
                </button>
              </div>
              <div className="editable-task-list">
                {activeList.items.map((item, index) => (
                  <SwipeableRow
                    key={item.id}
                    leftLabel={item.done ? 'Offen' : 'Erledigt'}
                    onSwipeLeft={() => updateListItem(activeList.id, index, { done: !item.done })}
                  >
                    <div className={item.done ? 'editable-task is-done' : 'editable-task'}>
                      <button
                        type="button"
                        className="task-check"
                        onClick={() => updateListItem(activeList.id, index, { done: !item.done })}
                        aria-pressed={item.done}
                      >
                        {item.done ? <Check size={17} /> : <Circle size={17} />}
                      </button>
                      <div className="editable-task__content dashboard-plus-editable-content">
                        <input
                          className="dashboard-plus-input dashboard-plus-input--title"
                          value={item.title}
                          onChange={event => updateListItem(activeList.id, index, { title: event.target.value })}
                          aria-label="Listeneintrag"
                        />
                        <input
                          className="dashboard-plus-input"
                          value={item.note}
                          onChange={event => updateListItem(activeList.id, index, { note: event.target.value })}
                          placeholder="Notiz"
                          aria-label="Notiz"
                        />
                      </div>
                      <div className="editable-task__actions">
                        <button type="button" className="icon-button" onClick={() => removeListItem(activeList.id, index)} aria-label="Löschen">
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </SwipeableRow>
                ))}
              </div>
              <button type="button" className="secondary-button secondary-button--full" onClick={() => addListItem(activeList.id)}>
                <Plus size={15} /> Eintrag hinzufügen
              </button>
            </>
          )}
        </section>
      </div>
      )}

      {!laborSearching && currentSection === 'stock' && (
      <div className="dashboard-plus-grid">
        <section className="card dashboard-plus-card dashboard-plus-card--wide">
          <SectionTitle eyebrow="Supplements" title="Bestände" action={<button type="button" className="small-button" onClick={() => onQuickAction('capture-stock')}><Plus size={14} /> Produkt</button>} />
          <div className="dashboard-plus-supplements">
            {dashboard.supplements.map((item, index) => {
              const daysLeft = supplementDaysRemaining(item.stock, item.dailyUse)
              const isLow = daysLeft !== null && daysLeft <= 7
              const accent = supplementAccent(item, index)
              return (
                <div
                  className={`supp-card dashboard-plus-supp-card${isLow ? ' is-low' : ''}`}
                  style={{ ['--supp-accent' as string]: accent }}
                  key={item.id}
                >
                  <input
                    className="dashboard-plus-input dashboard-plus-input--title"
                    value={item.name}
                    onChange={event => updateSupplement(index, { name: event.target.value })}
                    aria-label="Produktname"
                  />
                  <input
                    className="dashboard-plus-input"
                    value={item.brand}
                    onChange={event => updateSupplement(index, { brand: event.target.value })}
                    placeholder="Marke / Info"
                    aria-label="Marke oder Info"
                  />
                  <div className="dashboard-plus-supp-fields">
                    <label className="dashboard-plus-supp-field">
                      <span className="dashboard-plus-supp-label">Bestand</span>
                      <div className="dashboard-plus-inline-row">
                        <input
                          className="dashboard-plus-input"
                          type="number"
                          min="0"
                          value={item.stock}
                          onChange={event => updateSupplement(index, { stock: Number(event.target.value) || 0 })}
                          aria-label="Bestand"
                        />
                        <input
                          className="dashboard-plus-input dashboard-plus-input--unit"
                          value={item.unit}
                          onChange={event => updateSupplement(index, { unit: event.target.value })}
                          aria-label="Bestand Einheit"
                          placeholder="Einheit"
                        />
                      </div>
                    </label>
                    <label className="dashboard-plus-supp-field">
                      <span className="dashboard-plus-supp-label">Tagesdosis</span>
                      <div className="dashboard-plus-inline-row">
                        <input
                          className="dashboard-plus-input"
                          type="number"
                          min="0"
                          value={item.dailyUse}
                          onChange={event => updateSupplement(index, { dailyUse: Number(event.target.value) || 0 })}
                          aria-label="Tagesdosis"
                        />
                        <input
                          className="dashboard-plus-input dashboard-plus-input--unit"
                          value={item.dailyUnit}
                          onChange={event => updateSupplement(index, { dailyUnit: event.target.value })}
                          aria-label="Tagesdosis Einheit"
                          placeholder="Einheit"
                        />
                      </div>
                    </label>
                  </div>
                  {isLow && (
                    <>
                      <p className="dashboard-plus-supp-hint">
                        {daysLeft! <= 0
                          ? 'Bestand leer — nachbestellen'
                          : `Noch ca. ${daysLeft} ${daysLeft === 1 ? 'Tag' : 'Tage'} · nachbestellen`}
                      </p>
                      <button
                        type="button"
                        className="secondary-button secondary-button--full"
                        onClick={() => addSupplementToShopping(item)}
                      >
                        <ShoppingBag size={15} /> Auf Kaufliste
                      </button>
                    </>
                  )}
                  <button type="button" className="secondary-button secondary-button--full" onClick={() => removeSupplement(index)}>
                    <Trash2 size={15} /> Entfernen
                  </button>
                </div>
              )
            })}
          </div>
        </section>
      </div>
      )}

      {!laborSearching && currentSection === 'medications' && (
      <div className="dashboard-plus-grid">
        <section className="card dashboard-plus-card dashboard-plus-card--wide">
          <SectionTitle eyebrow="Gesundheit" title="Medikamente" action={<button type="button" className="small-button" onClick={() => onQuickAction('capture-med-log')}><Plus size={14} /> Einnahme</button>} />
          <div className="dashboard-plus-supplements">
            {dashboard.medications.map((item, index) => {
              const takenToday = isMedicationTakenToday(item, today)
              return (
              <div className="supp-card dashboard-plus-supp-card" style={{ borderTopColor: item.color }} key={item.id}>
                <div className="dashboard-plus-med-head">
                  <input className="dashboard-plus-input dashboard-plus-input--title" value={item.name} onChange={event => updateMedication(index, { name: event.target.value })} />
                  <button
                    type="button"
                    className={takenToday ? 'status-chip status-chip--good' : 'status-chip'}
                    onClick={() => updateMedication(index, {
                      takenDate: takenToday ? undefined : today,
                      taken: !takenToday,
                    })}
                    aria-pressed={takenToday}
                  >
                    <span className="status-chip__dot" />{takenToday ? 'Heute genommen' : 'Ausstehend'}
                  </button>
                </div>
                <div className="dashboard-plus-inline-row">
                  <input className="dashboard-plus-input" value={item.dosage} onChange={event => updateMedication(index, { dosage: event.target.value })} placeholder="Dosierung" aria-label="Dosierung" />
                  <input className="dashboard-plus-input" value={item.time} onChange={event => updateMedication(index, { time: event.target.value })} placeholder="Uhrzeit z. B. 08:00" aria-label="Uhrzeit" />
                </div>
                <label className={`med-remind-toggle${!medisRemindersEnabled ? ' is-muted' : ''}`}>
                  <input
                    type="checkbox"
                    checked={Boolean(item.remind)}
                    disabled={!medisRemindersEnabled}
                    onChange={event => updateMedication(index, { remind: event.target.checked })}
                  />
                  <span>
                    {medisRemindersEnabled
                      ? 'Erinnern zur Uhrzeit'
                      : 'Erinnern (in Einstellungen anschalten)'}
                  </span>
                </label>
                <input className="dashboard-plus-input" value={item.notes} onChange={event => updateMedication(index, { notes: event.target.value })} placeholder="Notizen" aria-label="Notizen" />
                <input className="dashboard-plus-input" value={item.effect} onChange={event => updateMedication(index, { effect: event.target.value })} placeholder="Wirkung" aria-label="Wirkung" />
                <input className="dashboard-plus-input" value={item.sideEffects} onChange={event => updateMedication(index, { sideEffects: event.target.value })} placeholder="Nebenwirkungen" aria-label="Nebenwirkungen" />
                <button type="button" className="secondary-button secondary-button--full" onClick={() => removeMedication(index)}>
                  <Trash2 size={15} /> Entfernen
                </button>
              </div>
              )
            })}
          </div>
        </section>
      </div>
      )}

      {!laborSearching && currentSection === 'goals' && (
      <div className="dashboard-plus-grid">
        <section className="card dashboard-plus-card dashboard-plus-card--wide">
          <SectionTitle eyebrow="Planung" title="Ziele" action={<button type="button" className="small-button" onClick={() => onQuickAction('capture-goal')}><Plus size={14} /> Ziel</button>} />
          <LifeAreaFilter value={goalAreaFilter} onChange={setGoalAreaFilter} />
          <div className="dashboard-plus-supplements">
            {dashboard.goals
              .map((goal, index) => ({ goal, index }))
              .filter(({ goal }) => matchesAreaFilter(resolveLifeArea({ explicit: goal.lifeArea }), goalAreaFilter))
              .map(({ goal, index }) => {
              const eta = daysUntil(goal.dueDate, today)
              const etaLabel = eta > 0
                ? `Noch ${eta} ${plural(eta, 'Tag', 'Tage')}`
                : eta === 0
                  ? 'Heute fällig'
                  : `${Math.abs(eta)} ${plural(Math.abs(eta), 'Tag', 'Tage')} überfällig`
              return (
                <div className="supp-card dashboard-plus-supp-card" style={{ borderTopColor: goal.color }} key={goal.id}>
                  <div className="dashboard-plus-goal-head">
                    <input className="dashboard-plus-input dashboard-plus-input--title" value={goal.title} onChange={event => updateGoal(index, { title: event.target.value })} aria-label="Ziel" />
                    <button
                      type="button"
                      className="dashboard-plus-goal-timeframe"
                      onClick={() => {
                        const order: DashboardPlusGoalTimeframe[] = ['Woche', 'Monat', 'Quartal', 'Jahr']
                        updateGoal(index, { timeframe: order[(order.indexOf(goal.timeframe) + 1) % order.length] })
                      }}
                    >
                      {goal.timeframe}
                    </button>
                  </div>
                  <div className="dashboard-plus-inline-row">
                    <input className="dashboard-plus-input" type="number" min="0" max="100" value={goal.percent} onChange={event => updateGoal(index, { percent: clampNumber(Number(event.target.value) || 0, 0, 100) })} aria-label="Prozent" />
                    <input className="dashboard-plus-input" type="date" value={goal.dueDate} onChange={event => updateGoal(index, { dueDate: event.target.value })} aria-label="Fällig am" />
                    <LifeAreaSelect compact value={goal.lifeArea} onChange={lifeArea => updateGoal(index, { lifeArea })} />
                  </div>
                  <div className="mini-progress" aria-hidden="true">
                    <span style={{ width: `${goal.percent}%` }} />
                  </div>
                  <div className="dashboard-plus-goal-eta">{etaLabel} · {goal.percent}%</div>
                  {onOpenGoal && (
                    <button type="button" className="secondary-button secondary-button--full" onClick={() => onOpenGoal(goal.id)}>
                      Ziel öffnen
                    </button>
                  )}
                  <button type="button" className="secondary-button secondary-button--full" onClick={() => removeGoal(index)}>
                    <Trash2 size={15} /> Entfernen
                  </button>
                </div>
              )
            })}
          </div>
        </section>
      </div>
      )}

      {!laborSearching && currentSection === 'shopping' && (
      <div className="dashboard-plus-grid">
        <section className="card dashboard-plus-card dashboard-plus-card--wide">
          <SectionTitle
            eyebrow="Kaufliste"
            title="Offen"
            action={<button type="button" className="small-button" onClick={() => onQuickAction('capture-shopping')}><Plus size={14} /> Artikel</button>}
          />
          <div className="shopping-list dashboard-plus-shopping-list">
            {dashboard.shopping.items.length === 0 && (
              <p className="dashboard-plus-empty-hint">Noch keine Artikel — füge den ersten hinzu.</p>
            )}
            {dashboard.shopping.items.map((item, index) => {
              return (
              <div className={item.done ? 'shop-item is-done' : 'shop-item'} key={item.id}>
                <div className="shop-icon" aria-hidden="true">
                  <ShoppingItemIcon icon={item.icon} />
                </div>
                <div className="shop-body dashboard-plus-shop-body">
                  <input className="dashboard-plus-input dashboard-plus-input--title" value={item.name} onChange={event => updateShoppingItem(index, { name: event.target.value })} aria-label="Artikel" placeholder="Artikel" />
                  <input className="dashboard-plus-input" value={item.note} onChange={event => updateShoppingItem(index, { note: event.target.value })} aria-label="Notiz oder Quelle" placeholder="Notiz / Quelle" />
                  {item.lowStock && (
                    <span className="status-chip status-chip--warn"><span className="status-chip__dot" />Bestand kritisch</span>
                  )}
                </div>
                <div className="dashboard-plus-shop-meta">
                  <input className="dashboard-plus-input dashboard-plus-input--money" type="number" min="0" step="0.01" value={item.price} onChange={event => updateShoppingItem(index, { price: Number(event.target.value) || 0 })} aria-label="Preis" />
                  <span className="shop-price">€</span>
                </div>
                <div className="dashboard-plus-shop-actions">
                  <button type="button" className="shop-check" onClick={() => updateShoppingItem(index, { done: !item.done })} aria-pressed={item.done} aria-label={item.done ? 'Als offen markieren' : 'Als erledigt markieren'} />
                  <button type="button" className="icon-button" onClick={() => removeShoppingItem(index)} aria-label="Artikel entfernen">
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
              )
            })}
          </div>
        </section>
      </div>
      )}

      {!laborSearching && currentSection === 'stats' && (
      <div className="dashboard-plus-grid">
        <section className="card dashboard-plus-card">
          <SectionTitle eyebrow="Stats" title="Diese Woche" />
          <div className="labor-live-stats">
            <div className="kpi-card"><span>Schnitt</span><strong>{liveStats.average}%</strong></div>
            <div className="kpi-card"><span>Best</span><strong>{liveStats.best}%</strong></div>
            <div className="kpi-card"><span>Rhythmus</span><strong>{liveStats.rhythm}</strong><small>Tage</small></div>
            <div className="kpi-card">
              <span>Gewicht</span>
              <strong>{liveStats.weight ? liveStats.weight.toFixed(1) : '—'}</strong>
              <small>
                {liveStats.weightDelta7 === null
                  ? 'kg'
                  : `kg · ${liveStats.weightDelta7 > 0 ? '+' : ''}${liveStats.weightDelta7} 7T`}
              </small>
            </div>
            <div className="kpi-card">
              <span>Schlaf</span>
              <strong>{liveStats.avgSleepHours !== null ? `${liveStats.avgSleepHours}h` : '—'}</strong>
              <small>7-Tage-Schnitt</small>
            </div>
          </div>
          <div className="labor-week-bars" aria-hidden="true">
            {liveStats.weeklyBars.map((value, index) => (
              <div key={liveStats.weekDates[index]} className="labor-week-bar">
                <span style={{ height: `${Math.max(value, 4)}%` }} />
                <small>{value}</small>
              </div>
            ))}
          </div>
          <div className="todo-card dashboard-plus-projects">
            {dashboard.stats.projects.map((project, index) => (
              <div className="todo-item dashboard-plus-project-row" key={project.id}>
                <div style={{ width: 10, height: 10, borderRadius: '50%', background: project.color, flexShrink: 0 }} />
                <div className="todo-body">
                  <input className="dashboard-plus-input dashboard-plus-input--title" value={project.name} onChange={event => onChange(current => ({
                    ...current,
                    stats: {
                      ...current.stats,
                      projects: current.stats.projects.map((item, projectIndex) => (projectIndex === index ? { ...item, name: event.target.value } : item)),
                    },
                  }))} />
                </div>
                <input className="dashboard-plus-input dashboard-plus-input--money dashboard-plus-input--percent" type="number" min="0" max="100" value={project.percent} onChange={event => onChange(current => ({
                  ...current,
                  stats: {
                    ...current.stats,
                    projects: current.stats.projects.map((item, projectIndex) => (projectIndex === index ? { ...item, percent: Number(event.target.value) || 0 } : item)),
                  },
                }))} />
              </div>
            ))}
          </div>
        </section>
      </div>
      )}

      {!laborSearching && currentSection === 'finance' && (
      <div className="dashboard-plus-grid">
        <section className="card dashboard-plus-card dashboard-plus-card--wide">
          <SectionTitle eyebrow="Finanzen" title="Verpflichtungen" />

          <div className="finance-kpi-row">
            <div className="finance-kpi">
              <span className="finance-kpi__label">Monatlich fix</span>
              <strong className="finance-kpi__value">€ {formatMoney(financeSummary.monthlyFixed)}</strong>
              <small className="finance-kpi__meta">{financeSummary.recurringCount} Fixkosten</small>
            </div>
            <div className="finance-kpi">
              <span className="finance-kpi__label">Offen</span>
              <strong className="finance-kpi__value">€ {formatMoney(financeSummary.openSum)}</strong>
              <small className="finance-kpi__meta">{financeSummary.openCount} offen</small>
            </div>
            <div className={`finance-kpi${financeSummary.overdueCount > 0 ? ' is-warning' : ''}`}>
              <span className="finance-kpi__label">Überfällig</span>
              <strong className="finance-kpi__value">€ {formatMoney(financeSummary.overdueSum)}</strong>
              <small className="finance-kpi__meta">
                {financeSummary.overdueCount} überfällig
                {financeSummary.pressure > 0 ? ` · Druck ${financeSummary.pressure}%` : ''}
              </small>
            </div>
          </div>

          {financeSummary.nextDue && (
            <div className="finance-next">
              <span className="eyebrow">Als Nächstes</span>
              <div className="finance-next__row">
                <strong>{financeSummary.nextDue.name}</strong>
                <span>
                  € {formatMoney(financeSummary.nextDue.amount)} · {financeSummary.nextDue.due}
                </span>
              </div>
            </div>
          )}

          {financeSummary.hints.length > 0 && (
            <div className="finance-hints">
              {financeSummary.hints.map(hint => (
                <p key={hint}>
                  <AlertCircle size={14} aria-hidden="true" />
                  <span>{hint}</span>
                </p>
              ))}
            </div>
          )}

          <div className="finance-lists">
            <div className="finance-list-block">
              <div className="finance-list-head">
                <div className="fin-section-label">
                  <CreditCard size={14} aria-hidden="true" />
                  <span>Fixkosten</span>
                </div>
                <button type="button" className="small-button" onClick={() => onQuickAction('capture-finance')}>
                  <Plus size={14} /> Fixkosten
                </button>
              </div>
              {dashboard.finances.recurring.length === 0 ? (
                <p className="dashboard-plus-empty-hint">
                  Noch keine Fixkosten — z. B. Miete, Versicherung, Abo.
                </p>
              ) : (
                <div className="dashboard-plus-bill-list">
                  {dashboard.finances.recurring.map((bill, index) =>
                    renderBillRow(bill, index, updateRecurringBill, removeRecurringBill),
                  )}
                </div>
              )}
            </div>

            <div className="finance-list-block">
              <div className="finance-list-head">
                <div className="fin-section-label">
                  <Receipt size={14} aria-hidden="true" />
                  <span>Offene Posten</span>
                </div>
                <button type="button" className="small-button" onClick={() => onQuickAction('capture-finance')}>
                  <Plus size={14} /> Rechnung
                </button>
              </div>
              {dashboard.finances.openBills.length === 0 ? (
                <p className="dashboard-plus-empty-hint">
                  Keine offenen Rechnungen — Einmalposten hier erfassen.
                </p>
              ) : (
                <div className="dashboard-plus-bill-list">
                  {dashboard.finances.openBills.map((bill, index) =>
                    renderBillRow(bill, index, updateOpenBill, removeOpenBill),
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
      )}

          {!laborSearching && (currentSection === 'todos' || currentSection === 'lists') && (
            <p className="dashboard-plus-footer">Wischen: links erledigen, rechts verschieben · lange drücken: Menü</p>
          )}
        </div>
      </div>

      {taskMenu && (() => {
        const items: ContextMenuItem[] = [
          { id: 'toggle', label: 'Erledigt umschalten' },
          { id: 'priority', label: 'Priorität wechseln' },
          {
            id: 'move',
            label: taskMenu.kind === 'focus' ? 'Zum aktiven Board' : 'Zum Fokus',
          },
          { id: 'delete', label: 'Löschen', danger: true },
        ]
        return (
          <ContextMenu
            x={taskMenu.x}
            y={taskMenu.y}
            title={taskMenu.title || 'Aufgabe'}
            items={items}
            onClose={() => setTaskMenu(null)}
            onSelect={id => {
              if (taskMenu.kind === 'focus') {
                const task = dashboard.focusTodos[taskMenu.index]
                if (!task) return
                if (id === 'toggle') updateFocusTask(taskMenu.index, { done: !task.done })
                if (id === 'priority') updateFocusTask(taskMenu.index, { priority: nextPriority(task.priority) })
                if (id === 'move') moveFocusToBoard(taskMenu.index)
                if (id === 'delete') removeFocusTask(taskMenu.index)
                return
              }
              const task = activeBoard?.tasks[taskMenu.index]
              if (!task || !activeBoard) return
              if (id === 'toggle') updateBoardTask(activeBoard.id, taskMenu.index, { done: !task.done })
              if (id === 'priority') updateBoardTask(activeBoard.id, taskMenu.index, { priority: nextPriority(task.priority) })
              if (id === 'move') moveBoardToFocus(activeBoard.id, taskMenu.index)
              if (id === 'delete') removeBoardTask(activeBoard.id, taskMenu.index)
            }}
          />
        )
      })()}
    </div>
  )
}

function ritualPhaseLabel(id: MorningRitualStepId): string {
  const phase = morningRitualPhase(id)
  switch (phase) {
    case 'gate':
      return 'Start'
    case 'heute':
      return 'Planung'
    case 'track':
      return 'Aktiv'
    default: {
      const _exhaustive: never = phase
      return _exhaustive
    }
  }
}

type SettingsCategory = 'general' | 'nutrition' | 'routine' | 'rituals' | 'dashboard' | 'devices' | 'data'

const SETTINGS_CATEGORIES: {
  id: SettingsCategory
  label: string
  hint: string
  icon: LucideIcon
}[] = [
  { id: 'general', label: 'Allgemein', hint: 'Name und Darstellung', icon: User },
  { id: 'nutrition', label: 'Ernährung', hint: 'Makros und Gewicht', icon: Utensils },
  { id: 'routine', label: 'Routine', hint: 'Habits und Fokus', icon: Sun },
  { id: 'rituals', label: 'Rituale', hint: 'Morgen- und Abend-Gate', icon: Moon },
  { id: 'dashboard', label: 'Dashboard', hint: 'Reiter und Layout', icon: LayoutGrid },
  { id: 'devices', label: 'Geräte', hint: 'Sync und Shortcuts', icon: Smartphone },
  { id: 'data', label: 'Daten', hint: 'Backup und Lab-Daten', icon: Database },
]

function SettingsModal({
  settings,
  lastBackupAt,
  deviceSync,
  onChange,
  onExport,
  onImport,
  onResetLabor,
  onDeviceSyncChange,
  onSyncNow,
  showToast,
  onClose,
  onPreviewMorningGate,
  onOpenIntegrations,
}: {
  settings: AppSettings
  lastBackupAt: string | null
  deviceSync: DeviceSyncCredentials | null
  onChange: (settings: AppSettings) => void
  onExport: () => void
  onImport: (file: File) => Promise<void>
  onResetLabor: () => void
  onDeviceSyncChange: (creds: DeviceSyncCredentials | null) => void
  onSyncNow: () => void
  showToast: (message: string) => void
  onClose: () => void
  onPreviewMorningGate: () => void
  onOpenIntegrations: () => void
}) {
  useModalBehavior(onClose)
  const importInputRef = useRef<HTMLInputElement | null>(null)
  const settingsBodyRef = useRef<HTMLDivElement | null>(null)
  const layout = settings.dashboardPlusLayout
  const [category, setCategory] = useState<SettingsCategory>('general')
  const [copiedShortcut, setCopiedShortcut] = useState<string | null>(null)
  const [pairCode, setPairCode] = useState<string | null>(null)
  const [pairExpiresAt, setPairExpiresAt] = useState<string | null>(null)
  const [joinCode, setJoinCode] = useState('')
  const [syncBusy, setSyncBusy] = useState(false)
  const [reloadBusy, setReloadBusy] = useState(false)
  const reloadLock = useRef(false)
  const [selfcareDraft, setSelfcareDraft] = useState('')
  const [appVersionLine, setAppVersionLine] = useState(() => formatRunningVersion({
    scriptName: selectRunningScriptName(
      [...document.querySelectorAll('script[src]')].map(node => node.getAttribute('src') ?? ''),
    ),
    serviceWorkerControlled: 'serviceWorker' in navigator && navigator.serviceWorker.controller != null,
  }))
  const ritualConfig = normalizeMorningRitualConfig(settings.morningRitual)

  useEffect(() => {
    settingsBodyRef.current?.scrollTo({ top: 0 })
  }, [category])

  useEffect(() => {
    const readVersion = () => {
      setAppVersionLine(formatRunningVersion({
        scriptName: selectRunningScriptName(
          [...document.querySelectorAll('script[src]')].map(node => node.getAttribute('src') ?? ''),
        ),
        serviceWorkerControlled: 'serviceWorker' in navigator && navigator.serviceWorker.controller != null,
      }))
    }
    readVersion()
    if (!('serviceWorker' in navigator)) return
    navigator.serviceWorker.addEventListener('controllerchange', readVersion)
    return () => navigator.serviceWorker.removeEventListener('controllerchange', readVersion)
  }, [])

  const onHardReload = async () => {
    if (reloadLock.current || reloadBusy) return
    if (!window.confirm(HARD_RELOAD_CONFIRM)) return
    reloadLock.current = true
    setReloadBusy(true)
    try {
      const outcome = await executeHardReload(browserHardReloadClient())
      if (!outcome.ok) {
        showToast(hardReloadErrorText(outcome.failures))
        reloadLock.current = false
        setReloadBusy(false)
      }
    } catch {
      showToast('App konnte nicht neu geladen werden.')
      reloadLock.current = false
      setReloadBusy(false)
    }
  }

  const moveDashboardTab = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= layout.order.length) return
    const nextOrder = [...layout.order]
    const [moved] = nextOrder.splice(index, 1)
    nextOrder.splice(target, 0, moved)
    onChange({ ...settings, dashboardPlusLayout: { ...layout, order: nextOrder } })
  }

  const toggleDashboardTabHidden = (id: DashboardPlusSection) => {
    const isHidden = layout.hidden.includes(id)
    if (!isHidden && layout.hidden.length >= DASHBOARD_PLUS_SECTION_IDS.length - 1) return
    const nextHidden = isHidden ? layout.hidden.filter(hiddenId => hiddenId !== id) : [...layout.hidden, id]
    onChange({ ...settings, dashboardPlusLayout: { ...layout, hidden: nextHidden } })
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={event => event.target === event.currentTarget && onClose()}>
      <div className="modal settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div className="modal-header">
          <div><span className="eyebrow">Life OS</span><h2 id="settings-title">Einstellungen</h2></div>
          <IconButton label="Schließen" onClick={onClose}><X size={18} /></IconButton>
        </div>

        <div className="settings-shell">
          <nav className="settings-nav" role="tablist" aria-label="Einstellungskategorien">
            {SETTINGS_CATEGORIES.map(item => {
              const Icon = item.icon
              const active = category === item.id
              return (
                <button
                  type="button"
                  key={item.id}
                  id={`settings-cat-${item.id}`}
                  role="tab"
                  className={active ? 'settings-nav-item is-active' : 'settings-nav-item'}
                  aria-selected={active}
                  title={item.hint}
                  onClick={() => setCategory(item.id)}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>
                    <strong>{item.label}</strong>
                    <small>{item.hint}</small>
                  </span>
                </button>
              )
            })}
          </nav>

          <div
            className="settings-body"
            ref={settingsBodyRef}
            role="tabpanel"
            aria-labelledby={`settings-cat-${category}`}
          >
        <div className="settings-section" hidden={category !== 'general'}>
          <h3>App-Version</h3>
          <p className="settings-help">{appVersionLine}</p>
          <div className="settings-actions">
            <button
              type="button"
              className="primary-button"
              disabled={reloadBusy}
              aria-busy={reloadBusy}
              onClick={() => { void onHardReload() }}
            >
              {reloadBusy ? 'Wird neu geladen …' : 'App neu laden'}
            </button>
          </div>
        </div>

        <div className="settings-section" hidden={category !== 'devices'}>
          <h3>Integrationen</h3>
          <p style={{ margin: '-6px 0 12px', fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Connectoren, Webhooks und Outbound-Events. Die Startseite bleibt unverändert.
          </p>
          <button type="button" className="secondary-button" onClick={onOpenIntegrations}>
            Integrationen öffnen
          </button>
        </div>

        <div className="settings-section" hidden={category !== 'routine'}>
          <h3>Tägliche Gewohnheiten</h3>
          <p style={{ margin: '-6px 0 12px', fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Aktive Habits erscheinen in der Routine. Wochentage steuern, an welchen Tagen sie fällig sind (leer = jeden Tag).
          </p>
          <div className="habit-settings-list">
            {DAILY_HABITS.map(h => {
              const active = settings.activeHabits.includes(h.id)
              const schedule = settings.habitSchedules[h.id]
              return (
                <div className="habit-settings-row" key={h.id}>
                  <button
                    type="button"
                    className={active ? 'choice-button is-active' : 'choice-button'}
                    onClick={() => onChange({
                      ...settings,
                      activeHabits: active
                        ? settings.activeHabits.filter(id => id !== h.id)
                        : [...settings.activeHabits, h.id],
                    })}
                    aria-pressed={active}
                  >
                    {h.label}
                  </button>
                  {active && (
                    <div className="weekday-chip-row" role="group" aria-label={`${h.label} Wochentage`}>
                      {WEEKDAY_LABELS.map(day => {
                        const selected = !schedule || schedule.includes(day.value)
                        return (
                          <button
                            type="button"
                            key={day.value}
                            className={selected ? 'weekday-chip is-active' : 'weekday-chip'}
                            onClick={() => onChange({
                              ...settings,
                              habitSchedules: toggleScheduleDay(settings.habitSchedules, h.id, day.value),
                            })}
                            aria-pressed={selected}
                          >
                            {day.short}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        <div className="settings-section" hidden={category !== 'dashboard'}>
          <h3>Dashboard+ Reiter</h3>
          <p style={{ margin: '-6px 0 12px', fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Reihenfolge und Sichtbarkeit der Dashboard+ Bereiche anpassen. Mindestens ein Reiter bleibt sichtbar.
          </p>
          <ul className="reorder-list">
            {layout.order.map((id, index) => {
              const tab = DASHBOARD_PLUS_TABS.find(t => t.id === id)
              if (!tab) return null
              const hidden = layout.hidden.includes(id)
              return (
                <li key={id} className={hidden ? 'reorder-row is-hidden' : 'reorder-row'}>
                  <tab.icon size={16} />
                  <span className="reorder-row__label">{tab.label}</span>
                  <div className="reorder-row__actions">
                    <IconButton
                      label={`${tab.label} nach oben verschieben`}
                      onClick={() => moveDashboardTab(index, -1)}
                      disabled={index === 0}
                    >
                      <ChevronUp size={15} />
                    </IconButton>
                    <IconButton
                      label={`${tab.label} nach unten verschieben`}
                      onClick={() => moveDashboardTab(index, 1)}
                      disabled={index === layout.order.length - 1}
                    >
                      <ChevronDown size={15} />
                    </IconButton>
                    <IconButton
                      label={hidden ? `${tab.label} einblenden` : `${tab.label} ausblenden`}
                      onClick={() => toggleDashboardTabHidden(id)}
                      className={hidden ? '' : 'is-active'}
                    >
                      {hidden ? <EyeOff size={15} /> : <Eye size={15} />}
                    </IconButton>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>

        <div className="settings-section" hidden={category !== 'general'}>
          <h3>Profil</h3>
          <p className="settings-help">Name erscheint in der Begrüßung und im Tagesablauf.</p>
          <label className="text-field">
            <span>Name</span>
            <input value={settings.name} placeholder="Dein Name" onChange={event => onChange({ ...settings, name: event.target.value })} />
          </label>
        </div>

        <div className="settings-section" hidden={category !== 'general'}>
          <h3>Darstellung</h3>
          <div className="theme-segment" role="group" aria-label="Farbschema">
            {(['light', 'dark', 'system'] as ThemePreference[]).map(theme => (
              <button
                type="button"
                key={theme}
                className={settings.theme === theme ? 'is-active' : ''}
                onClick={() => onChange({ ...settings, theme })}
                aria-pressed={settings.theme === theme}
              >
                {theme === 'light' ? <Sun size={16} /> : theme === 'dark' ? <Moon size={16} /> : <Sparkles size={16} />}
                {theme === 'light' ? 'Hell' : theme === 'dark' ? 'Dunkel' : 'System'}
              </button>
            ))}
          </div>
          <p className="settings-help" style={{ marginTop: 14 }}>Akzentfarbe</p>
          <div className="accent-swatch-row" role="group" aria-label="Akzentfarbe">
            {ACCENT_OPTIONS.map(option => (
              <button
                type="button"
                key={option.id}
                className={settings.accent === option.id ? 'accent-swatch is-active' : 'accent-swatch'}
                style={{ ['--swatch' as string]: option.swatch }}
                onClick={() => onChange({ ...settings, accent: option.id })}
                aria-pressed={settings.accent === option.id}
                aria-label={`Akzentfarbe ${option.label}`}
                title={option.label}
              >
                {settings.accent === option.id && <Check size={14} />}
              </button>
            ))}
          </div>
        </div>

        <div className="settings-section" hidden={category !== 'routine'}>
          <h3>Zeitkapazität pro Tag</h3>
          <p className="settings-help">Verfügbare Minuten für Aufgaben nach Abzug von Arbeit, festen Terminen und Grundbedürfnissen. LifeOS reserviert zusätzlich 20 % Puffer.</p>
          <label className="text-field"><span>Verfügbare Minuten</span><input type="number" min={0} max={1440} step={15} value={settings.dailyCapacityMinutes ?? 360} onChange={event => onChange({ ...settings, dailyCapacityMinutes: clampNumber(Number(event.target.value), 0, 1440) })} /></label>
          <h3>Standard-Fokus</h3>
          <p className="settings-help">
            Fallback für neue Anker und wenn keine eigene Dauer gesetzt ist. Pro Aufgabe kannst du die Dauer beim Bearbeiten überschreiben.
          </p>
          <div className="duration-grid settings-focus-duration">
            {[10, 25, 45].map(minutes => (
              <button
                type="button"
                key={minutes}
                className={settings.focusMinutes === minutes ? 'duration-button is-active' : 'duration-button'}
                onClick={() => onChange({ ...settings, focusMinutes: minutes })}
                aria-pressed={settings.focusMinutes === minutes}
              >
                <strong>{minutes}</strong>
                <span>Min.</span>
              </button>
            ))}
          </div>
          <label className="text-field" style={{ marginTop: 12 }}>
            <span>Eigene Minuten</span>
            <input
              type="number"
              min={5}
              max={120}
              step={5}
              value={settings.focusMinutes}
              onChange={event => onChange({
                ...settings,
                focusMinutes: clampNumber(Number(event.target.value) || 25, 5, 120),
              })}
            />
          </label>
        </div>

        <div className="settings-section" hidden={category !== 'nutrition'}>
          <h3>Makros</h3>
          <p className="settings-help">Tagesziele für Protein, Kalorien und Kohlenhydrate.</p>
          <div className="settings-grid">
            <label className="text-field"><span>Proteinziel in g</span><input type="number" min="50" max="400" step="5" value={settings.proteinGoal} onChange={event => onChange({ ...settings, proteinGoal: clampNumber(Number(event.target.value) || 150, 50, 400) })} /></label>
            <label className="text-field"><span>Kalorienziel</span><input type="number" min="1000" max="8000" step="50" value={settings.calorieGoal} onChange={event => onChange({ ...settings, calorieGoal: clampNumber(Number(event.target.value) || 3500, 1000, 8000) })} /></label>
            <label className="text-field"><span>Fettziel in g</span><input type="number" min="20" max="200" step="5" value={settings.fatGoal} onChange={event => onChange({ ...settings, fatGoal: clampNumber(Number(event.target.value) || 70, 20, 200) })} /></label>
            <label className="text-field"><span>KH-Ziel in g</span><input type="number" min="50" max="500" step="5" value={settings.carbsGoal} onChange={event => onChange({ ...settings, carbsGoal: clampNumber(Number(event.target.value) || 250, 50, 500) })} /></label>
            <label className="text-field"><span>Ballaststoffe in g</span><input type="number" min="10" max="80" step="1" value={settings.fiberGoal} onChange={event => onChange({ ...settings, fiberGoal: clampNumber(Number(event.target.value) || 30, 10, 80) })} /></label>
          </div>
        </div>

        <div className="settings-section" hidden={category !== 'nutrition'}>
          <h3>Körper</h3>
          <p className="settings-help">Größe für den BMI, Start- und Zielgewicht für Lab.</p>
          <div className="settings-grid">
            <label className="text-field"><span>Körpergröße in cm</span><input type="number" min="0" max="250" step="1" value={settings.heightCm || ''} placeholder="für BMI" onChange={event => onChange({ ...settings, heightCm: clampNumber(Number(event.target.value) || 0, 0, 250) })} /></label>
            <label className="text-field"><span>Gewichtsziel in kg</span><input type="number" min="0" max="300" step="0.1" value={settings.weightGoalKg || ''} placeholder="z. B. 70" onChange={event => onChange({ ...settings, weightGoalKg: clampNumber(Number(event.target.value) || 0, 0, 300) })} /></label>
            <label className="text-field"><span>Startgewicht in kg</span><input type="number" min="0" max="300" step="0.1" value={settings.weightStartKg || ''} placeholder="leer = erster Wert" onChange={event => onChange({ ...settings, weightStartKg: clampNumber(Number(event.target.value) || 0, 0, 300) })} /></label>
          </div>
        </div>

        <div className="settings-section" hidden={category !== 'rituals'}>
          <h3>Abend-Gate</h3>
          <p className="settings-help">
            Ab dieser Uhrzeit erscheint der Tagesabschluss. Punkte steuern, was noch zählt.
          </p>
          <div className="settings-actions">
            <button
              type="button"
              className={settings.eveningGate.enabled ? 'choice-button is-active' : 'choice-button'}
              aria-pressed={settings.eveningGate.enabled}
              onClick={() => onChange({
                ...settings,
                eveningGate: { ...settings.eveningGate, enabled: !settings.eveningGate.enabled },
              })}
            >
              {settings.eveningGate.enabled ? 'Gate an' : 'Gate aus'}
            </button>
          </div>
          {settings.eveningGate.enabled && (
            <>
              <label className="select-field" style={{ marginTop: 14 }}>
                <span>Ab Uhrzeit</span>
                <select
                  value={settings.eveningGate.fromHour}
                  onChange={event => onChange({
                    ...settings,
                    eveningGate: {
                      ...settings.eveningGate,
                      fromHour: clampNumber(Number(event.target.value) || 17, 15, 22),
                    },
                  })}
                >
                  {[15, 16, 17, 18, 19, 20, 21, 22].map(hour => (
                    <option key={hour} value={hour}>
                      {`${String(hour).padStart(2, '0')}:00`}
                    </option>
                  ))}
                </select>
              </label>
              <p className="settings-help" style={{ marginTop: 14 }}>Abschluss-Punkte</p>
              <div className="choice-grid">
                {EVENING_CLOSE_CHECK_IDS.map(id => {
                  const meta = EVENING_CLOSE_CHECK_META[id]
                  const active = !settings.eveningGate.hiddenChecks.includes(id)
                  return (
                    <button
                      type="button"
                      key={id}
                      className={active ? 'choice-button is-active' : 'choice-button'}
                      aria-pressed={active}
                      onClick={() => {
                        const hiddenChecks = active
                          ? [...settings.eveningGate.hiddenChecks, id]
                          : settings.eveningGate.hiddenChecks.filter(check => check !== id)
                        const nextHidden = hiddenChecks.length >= EVENING_CLOSE_CHECK_IDS.length
                          ? settings.eveningGate.hiddenChecks.filter(check => check !== id)
                          : hiddenChecks
                        onChange({
                          ...settings,
                          eveningGate: { ...settings.eveningGate, hiddenChecks: nextHidden as EveningCloseCheckId[] },
                        })
                      }}
                    >
                      {meta.label}
                    </button>
                  )
                })}
              </div>
            </>
          )}
        </div>

        <div className="settings-section" hidden={category !== 'rituals'}>
          <h3>Morgen-Ritual</h3>
          <p className="settings-help">
            Reihenfolge, Regeln und Zeiten steuerst du unten. Jeder Timer wird weiterhin manuell gestartet.
          </p>
          <div className="settings-actions">
            <button
              type="button"
              className={settings.morningGateEnabled ? 'choice-button is-active' : 'choice-button'}
              aria-pressed={settings.morningGateEnabled}
              onClick={() => onChange({ ...settings, morningGateEnabled: !settings.morningGateEnabled })}
            >
              {settings.morningGateEnabled ? 'Ritual an' : 'Ritual aus'}
            </button>
            {settings.morningGateEnabled && (
              <button type="button" className="secondary-button" onClick={onPreviewMorningGate}>
                Ablauf jetzt öffnen
              </button>
            )}
          </div>
          {settings.morningGateEnabled && (
            <div className="settings-grid" style={{ marginTop: 14 }}>
              <label className="text-field">
                <span>Shake Protein g</span>
                <input
                  type="number"
                  min={0}
                  max={80}
                  value={ritualConfig.shakeMeal.proteinGrams}
                  onChange={event => onChange({
                    ...settings,
                    morningRitual: {
                      ...ritualConfig,
                      shakeMeal: {
                        ...ritualConfig.shakeMeal,
                        proteinGrams: clampNumber(Number(event.target.value) || 0, 0, 80),
                      },
                    },
                  })}
                />
              </label>
              <label className="text-field">
                <span>Shake kcal</span>
                <input
                  type="number"
                  min={0}
                  max={800}
                  value={ritualConfig.shakeMeal.calories}
                  onChange={event => onChange({
                    ...settings,
                    morningRitual: {
                      ...ritualConfig,
                      shakeMeal: {
                        ...ritualConfig.shakeMeal,
                        calories: clampNumber(Number(event.target.value) || 0, 0, 800),
                      },
                    },
                  })}
                />
              </label>
              <label className="text-field">
                <span>Shake Fett g</span>
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={ritualConfig.shakeMeal.fatGrams}
                  onChange={event => onChange({
                    ...settings,
                    morningRitual: {
                      ...ritualConfig,
                      shakeMeal: {
                        ...ritualConfig.shakeMeal,
                        fatGrams: clampNumber(Number(event.target.value) || 0, 0, 40),
                      },
                    },
                  })}
                />
              </label>
              <label className="text-field">
                <span>Shake KH g</span>
                <input
                  type="number"
                  min={0}
                  max={80}
                  value={ritualConfig.shakeMeal.carbsGrams}
                  onChange={event => onChange({
                    ...settings,
                    morningRitual: {
                      ...ritualConfig,
                      shakeMeal: {
                        ...ritualConfig.shakeMeal,
                        carbsGrams: clampNumber(Number(event.target.value) || 0, 0, 80),
                      },
                    },
                  })}
                />
              </label>
            </div>
          )}
          {settings.morningGateEnabled && (
            <div className="ritual-card-overview">
              <p className="settings-help">
                Alle Karten in Ablauf-Reihenfolge. Regeln erscheinen direkt auf der jeweiligen Karte.
                Timer-Zeiten steuern den echten Timer; Planzeiten sind Richtwerte.
              </p>
              <ol className="ritual-card-grid">
                {ritualConfig.stepOrder.map((id, index) => {
                  const hidden = ritualConfig.hiddenSteps.includes(id)
                  const meta = morningRitualMeta(id, ritualConfig)
                  return (
                    <li key={id} className={hidden ? 'ritual-config-card is-hidden' : 'ritual-config-card'}>
                      <div className="ritual-config-card__head">
                        <div className="ritual-config-card__number" aria-hidden="true">
                          {String(index + 1).padStart(2, '0')}
                        </div>
                        <div className="ritual-config-card__title">
                          <span>{ritualPhaseLabel(id)}</span>
                          <strong>{meta.label}</strong>
                          <small>{hidden ? 'Wird übersprungen' : meta.hint}</small>
                        </div>
                        <div className="ritual-config-card__actions">
                          <IconButton
                            label={`${meta.label} nach oben`}
                            disabled={index === 0}
                            onClick={() => onChange({
                              ...settings,
                              morningRitual: {
                                ...ritualConfig,
                                stepOrder: moveRitualStep(ritualConfig.stepOrder, index, -1),
                              },
                            })}
                          >
                            <ChevronUp size={15} />
                          </IconButton>
                          <IconButton
                            label={`${meta.label} nach unten`}
                            disabled={index === ritualConfig.stepOrder.length - 1}
                            onClick={() => onChange({
                              ...settings,
                              morningRitual: {
                                ...ritualConfig,
                                stepOrder: moveRitualStep(ritualConfig.stepOrder, index, 1),
                              },
                            })}
                          >
                            <ChevronDown size={15} />
                          </IconButton>
                          <IconButton
                            label={hidden ? `${meta.label} einblenden` : `${meta.label} ausblenden`}
                            className={hidden ? '' : 'is-active'}
                            onClick={() => {
                              const hiddenSteps = hidden
                                ? ritualConfig.hiddenSteps.filter(step => step !== id)
                                : [...ritualConfig.hiddenSteps, id]
                              onChange({
                                ...settings,
                                morningRitual: { ...ritualConfig, hiddenSteps },
                              })
                            }}
                          >
                            {hidden ? <EyeOff size={15} /> : <Eye size={15} />}
                          </IconButton>
                        </div>
                      </div>

                      <div className="ritual-config-card__body">
                        <label className="text-field ritual-rule-field">
                          <span>Eigene Regel</span>
                          <textarea
                            rows={3}
                            maxLength={240}
                            value={ritualConfig.stepRules[id]}
                            onChange={event => onChange({
                              ...settings,
                              morningRitual: {
                                ...ritualConfig,
                                stepRules: {
                                  ...ritualConfig.stepRules,
                                  [id]: event.target.value.slice(0, 240),
                                },
                              },
                            })}
                          />
                        </label>
                        <RitualDurationFields
                          id={id}
                          config={ritualConfig}
                          onChange={morningRitual => onChange({ ...settings, morningRitual })}
                        />

                        {id === 'commitment' && (
                          <label className="text-field ritual-card-wide-field">
                            <span>Persönlicher Satz</span>
                            <textarea
                              rows={4}
                              maxLength={800}
                              value={ritualConfig.commitmentText}
                              onChange={event => onChange({
                                ...settings,
                                morningRitual: {
                                  ...ritualConfig,
                                  commitmentText: event.target.value.slice(0, 800),
                                },
                              })}
                            />
                          </label>
                        )}
                        {id === 'commitment' && (
                          <label className="text-field ritual-card-wide-field">
                            <span>Dokument-ID, falls mehrere Vereinbarungen existieren</span>
                            <input
                              value={ritualConfig.commitmentDocumentId}
                              onChange={event => onChange({
                                ...settings,
                                morningRitual: {
                                  ...ritualConfig,
                                  commitmentDocumentId: event.target.value.slice(0, 80),
                                },
                              })}
                            />
                          </label>
                        )}
                        {id === 'gratitude' && (
                          <label className="text-field ritual-card-wide-field">
                            <span>Text zum lauten Vorlesen</span>
                            <textarea
                              rows={5}
                              maxLength={1200}
                              value={ritualConfig.gratitudeText}
                              onChange={event => onChange({
                                ...settings,
                                morningRitual: {
                                  ...ritualConfig,
                                  gratitudeText: event.target.value.slice(0, 1200),
                                },
                              })}
                            />
                          </label>
                        )}

                        {id === 'selfcare' && (
                          <div className="ritual-card-wide-field">
                            <span className="ritual-config-card__field-label">Checkliste</span>
                            <div className="habit-settings-list">
                              {ritualConfig.selfcareItems.map(item => (
                                <button
                                  type="button"
                                  key={item.id}
                                  className="choice-button is-active"
                                  onClick={() => {
                                    if (ritualConfig.selfcareItems.length <= 1) return
                                    onChange({
                                      ...settings,
                                      morningRitual: {
                                        ...ritualConfig,
                                        selfcareItems: ritualConfig.selfcareItems.filter(entry => entry.id !== item.id),
                                      },
                                    })
                                  }}
                                >
                                  {item.label}
                                </button>
                              ))}
                            </div>
                            <label className="text-field" style={{ marginTop: 8 }}>
                              <span>Selfcare-Punkt hinzufügen</span>
                              <input
                                value={selfcareDraft}
                                placeholder="z. B. Haar stylen"
                                onChange={event => setSelfcareDraft(event.target.value)}
                                onKeyDown={event => {
                                  if (event.key !== 'Enter') return
                                  event.preventDefault()
                                  const label = selfcareDraft.trim()
                                  if (!label) return
                                  onChange({
                                    ...settings,
                                    morningRitual: {
                                      ...ritualConfig,
                                      selfcareItems: normalizeSelfcareItems([
                                        ...ritualConfig.selfcareItems,
                                        { id: `selfcare-${Date.now()}`, label },
                                      ]),
                                    },
                                  })
                                  setSelfcareDraft('')
                                }}
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ol>
            </div>
          )}
        </div>

        <div className="settings-section" hidden={category !== 'devices'}>
          <h3>iPhone · Kurzbefehle</h3>
          <p className="settings-help">
            In Kurzbefehle → „URL öffnen“. Life OS als PWA auf dem Home Screen speichern (Teilen → Zum Home-Bildschirm), dann bleiben Daten stabiler.
            Ray-Ban / Meta AI ohne Sync: URL mit <code>?action=note&amp;text=…</code> öffnen. Mit Sync: Webhook unten.
          </p>
          <div className="shortcut-recipe-list">
            {SHORTCUT_RECIPES.map(recipe => {
              const url = buildActionUrl(recipe.kind, recipe.text ? { text: recipe.text } : undefined)
              return (
                <div key={recipe.kind} className="shortcut-recipe">
                  <div>
                    <strong>{recipe.label}</strong>
                    <span>{recipe.hint}</span>
                    <code>{url.replace(/^https?:\/\/[^/]+/, '')}</code>
                  </div>
                  <button
                    type="button"
                    className="small-button"
                    onClick={async () => {
                      const ok = await copyText(url)
                      if (!ok) return
                      setCopiedShortcut(recipe.kind)
                      window.setTimeout(() => setCopiedShortcut(current => (current === recipe.kind ? null : current)), 1600)
                    }}
                  >
                    {copiedShortcut === recipe.kind ? 'Kopiert' : 'URL kopieren'}
                  </button>
                </div>
              )
            })}
          </div>
          <p className="settings-help">
            Fokus mit Dauer: <code>?action=focus&amp;min=25</code>. Werte ohne UI:
            <code>?action=log&amp;protein=180&amp;water=2.5</code> oder
            <code>?action=log&amp;text=180g%20protein</code>. Aufgabe direkt:
            <code>?action=add-task&amp;title=Creatine%20holen</code>.
            Notiz (Journal + Kurznotiz): <code>?action=note&amp;text=Idee</code>.
          </p>
        </div>

        <div className="settings-section" hidden={category !== 'devices'}>
          <h3>Geräte-Sync</h3>
          <p className="settings-help">
            Einmal koppeln, danach automatisch: Speichern lädt hoch, Öffnen/alle 60s holt Updates.
          </p>
          {deviceSync ? (
            <>
              <p className="settings-help">
                Verbunden seit {new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(deviceSync.pairedAt))}
                {deviceSync.lastSyncedAt
                  ? ` · zuletzt ${new Intl.DateTimeFormat('de-DE', { timeStyle: 'short' }).format(new Date(deviceSync.lastSyncedAt))} Uhr`
                  : ''}
              </p>
              {pairCode && (
                <div className="sync-pair-code" aria-live="polite">
                  <strong>{pairCode}</strong>
                  <span>
                    Code gültig bis{' '}
                    {pairExpiresAt
                      ? new Intl.DateTimeFormat('de-DE', { timeStyle: 'short' }).format(new Date(pairExpiresAt))
                      : '—'}{' '}
                    Uhr
                  </span>
                </div>
              )}
              <div className="settings-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={syncBusy}
                  onClick={async () => {
                    setSyncBusy(true)
                    try {
                      const result = await refreshPairCode()
                      setPairCode(result.pairCode)
                      setPairExpiresAt(result.expiresAt)
                      showToast('Code erzeugt — auf dem anderen Gerät eingeben.')
                    } catch (error) {
                      showToast(error instanceof Error ? error.message : 'Code fehlgeschlagen.')
                    } finally {
                      setSyncBusy(false)
                    }
                  }}
                >
                  Weiteres Gerät koppeln
                </button>
                <button type="button" className="secondary-button" disabled={syncBusy} onClick={onSyncNow}>
                  Jetzt synchronisieren
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={syncBusy}
                  onClick={() => {
                    if (!window.confirm('Sync auf diesem Gerät trennen? Daten bleiben lokal.')) return
                    clearSyncCredentials()
                    setPairCode(null)
                    setPairExpiresAt(null)
                    onDeviceSyncChange(null)
                    showToast('Sync getrennt.')
                  }}
                >
                  Sync trennen
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="settings-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={syncBusy}
                  onClick={async () => {
                    setSyncBusy(true)
                    setPairCode(null)
                    try {
                      const result = await createDevicePairing()
                      setPairCode(result.pairCode)
                      setPairExpiresAt(result.expiresAt)
                      onDeviceSyncChange(loadSyncCredentials())
                      showToast(`Code: ${result.pairCode}`)
                    } catch (error) {
                      showToast(error instanceof Error ? error.message : 'Koppeln fehlgeschlagen.')
                    } finally {
                      setSyncBusy(false)
                    }
                  }}
                >
                  {syncBusy ? 'Code wird erzeugt …' : 'Dieses Gerät als Start koppeln'}
                </button>
              </div>
              {pairCode && (
                <div className="sync-pair-code" aria-live="polite">
                  <strong>{pairCode}</strong>
                  <span>Auf dem anderen Gerät unten eingeben</span>
                </div>
              )}
              {syncBusy && !pairCode && (
                <p className="settings-help">Warte auf Sync-Server …</p>
              )}
              <label className="text-field" style={{ marginTop: 12 }}>
                <span>Code von anderem Gerät</span>
                <input
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  placeholder="6-stelliger Code"
                  value={joinCode}
                  onChange={event => setJoinCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                />
              </label>
              <div className="settings-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={syncBusy || joinCode.length !== 6}
                  onClick={async () => {
                    setSyncBusy(true)
                    try {
                      const creds = await joinDevicePairing(joinCode)
                      setJoinCode('')
                      onDeviceSyncChange(creds)
                      showToast('Gerät gekoppelt — Sync läuft automatisch.')
                    } catch (error) {
                      showToast(error instanceof Error ? error.message : 'Beitritt fehlgeschlagen.')
                    } finally {
                      setSyncBusy(false)
                    }
                  }}
                >
                  Mit Code verbinden
                </button>
              </div>
            </>
          )}
        </div>

        <div className="settings-section" hidden={category !== 'devices'}>
          <h3>Webhook</h3>
          {deviceSync ? (
            <>
              <p className="settings-help">
                Kurzbefehle, Watch, Ray-Ban Meta oder andere Apps können schreiben, ohne die App zu öffnen.
                Token nicht teilen — wer ihn hat, kann Tage überschreiben.
              </p>
              <div className="shortcut-recipe-list">
                <div className="shortcut-recipe">
                  <div>
                    <strong>POST URL</strong>
                    <span>JSON an diesen Endpunkt senden</span>
                    <code>{`${window.location.origin}/api/hooks`}</code>
                  </div>
                  <button
                    type="button"
                    className="small-button"
                    onClick={async () => {
                      const ok = await copyText(`${window.location.origin}/api/hooks`)
                      if (!ok) return
                      setCopiedShortcut('webhook-url')
                      window.setTimeout(() => setCopiedShortcut(current => (current === 'webhook-url' ? null : current)), 1600)
                    }}
                  >
                    {copiedShortcut === 'webhook-url' ? 'Kopiert' : 'URL kopieren'}
                  </button>
                </div>
                <div className="shortcut-recipe">
                  <div>
                    <strong>Beispiel JSON</strong>
                    <span>type: log, quick, task oder note</span>
                    <code>{`{"roomId":"${deviceSync.roomId}","deviceToken":"${deviceSync.deviceToken}","type":"log","proteinGrams":180}`}</code>
                  </div>
                  <button
                    type="button"
                    className="small-button"
                    onClick={async () => {
                      const ok = await copyText(JSON.stringify({
                        roomId: deviceSync.roomId,
                        deviceToken: deviceSync.deviceToken,
                        type: 'log',
                        proteinGrams: 180,
                      }, null, 2))
                      if (!ok) return
                      setCopiedShortcut('webhook-json')
                      window.setTimeout(() => setCopiedShortcut(current => (current === 'webhook-json' ? null : current)), 1600)
                    }}
                  >
                    {copiedShortcut === 'webhook-json' ? 'Kopiert' : 'JSON kopieren'}
                  </button>
                </div>
                <div className="shortcut-recipe">
                  <div>
                    <strong>Brille-Notiz JSON</strong>
                    <span>Kurzbefehl: Text aus WhatsApp/Notizen in text setzen</span>
                    <code>{`{"roomId":"${deviceSync.roomId}","deviceToken":"${deviceSync.deviceToken}","type":"note","text":"DEIN TEXT"}`}</code>
                  </div>
                  <button
                    type="button"
                    className="small-button"
                    onClick={async () => {
                      const ok = await copyText(JSON.stringify({
                        roomId: deviceSync.roomId,
                        deviceToken: deviceSync.deviceToken,
                        type: 'note',
                        text: 'DEIN TEXT',
                      }, null, 2))
                      if (!ok) return
                      setCopiedShortcut('webhook-note')
                      window.setTimeout(() => setCopiedShortcut(current => (current === 'webhook-note' ? null : current)), 1600)
                    }}
                  >
                    {copiedShortcut === 'webhook-note' ? 'Kopiert' : 'JSON kopieren'}
                  </button>
                </div>
              </div>
              <div className="settings-help glasses-hook-help">
                <p>Ray-Ban Meta → Life OS (ohne Native-App):</p>
                <ol>
                  <li>Brille: „Hey Meta, schick mir per WhatsApp: …“ oder in die iPhone-Notizen.</li>
                  <li>Kurzbefehle → Automation: neue WhatsApp-Nachricht von dir selbst, oder Teilen-Sheet aus Notizen.</li>
                  <li>Aktion „URL-Inhalt abrufen“: POST auf die Webhook-URL, JSON-Typ <code>note</code>, Text = Diktat.</li>
                  <li>Life OS holt die Notiz beim nächsten Sync — Journal + Kurznotiz.</li>
                </ol>
              </div>
              <p className="settings-help">
                Quick-Text: <code>{`{"type":"quick","text":"180g protein"}`}</code>
                · Aufgabe: <code>{`{"type":"task","title":"Creatine holen"}`}</code>
                · Energie: <code>{`{"type":"log","energy":"high"}`}</code>
                · Notiz: <code>{`{"type":"note","text":"Idee vom Gehen"}`}</code>
              </p>
              <div className="shortcut-recipe-list" style={{ marginTop: 16 }}>
                <div className="shortcut-recipe">
                  <div>
                    <strong>Apple Health Ingest</strong>
                    <span>Waage in Fitdays oder Bitfit → Apple Health → Health Auto Export an diesen Endpunkt</span>
                    <code>{`${window.location.origin}/api/health/ingest`}</code>
                  </div>
                  <button
                    type="button"
                    className="small-button"
                    onClick={async () => {
                      const ok = await copyText(`${window.location.origin}/api/health/ingest`)
                      if (!ok) return
                      setCopiedShortcut('health-url')
                      window.setTimeout(() => setCopiedShortcut(current => (current === 'health-url' ? null : current)), 1600)
                    }}
                  >
                    {copiedShortcut === 'health-url' ? 'Kopiert' : 'URL kopieren'}
                  </button>
                </div>
                <div className="shortcut-recipe">
                  <div>
                    <strong>Health-Header</strong>
                    <span>In Health Auto Export als eigene HTTP-Header setzen</span>
                    <code>{`Authorization: Bearer ${deviceSync.deviceToken}\nX-Life-Os-Room: ${deviceSync.roomId}`}</code>
                  </div>
                  <button
                    type="button"
                    className="small-button"
                    onClick={async () => {
                      const ok = await copyText(`Authorization: Bearer ${deviceSync.deviceToken}\nX-Life-Os-Room: ${deviceSync.roomId}`)
                      if (!ok) return
                      setCopiedShortcut('health-headers')
                      window.setTimeout(() => setCopiedShortcut(current => (current === 'health-headers' ? null : current)), 1600)
                    }}
                  >
                    {copiedShortcut === 'health-headers' ? 'Kopiert' : 'Header kopieren'}
                  </button>
                </div>
              </div>
              <p className="settings-help">
                Health Auto Export kann das native JSON schicken. Einfacher Test:
                <code>{`{"metric":"weight","value":56.8,"unit":"kg","date":"2026-09-13T07:42:00+02:00","source":"Fitdays"}`}</code>
              </p>
            </>
          ) : (
            <p className="settings-help">
              Zuerst Geräte-Sync koppeln. Danach erscheint hier die Webhook-URL mit Token.
            </p>
          )}
        </div>

        <div className="settings-section" hidden={category !== 'data'}>
          <h3>Medis-Erinnerungen</h3>
          <p className="settings-help">
            Nur mit Opt-in. Pro Medikament „Erinnern“ setzen und Uhrzeit eintragen. System-Benachrichtigungen nur, wenn du sie hier erlaubst.
          </p>
          <div className="settings-actions">
            <button
              type="button"
              className={settings.medisRemindersEnabled ? 'choice-button is-active' : 'choice-button'}
              aria-pressed={settings.medisRemindersEnabled}
              onClick={() => onChange({ ...settings, medisRemindersEnabled: !settings.medisRemindersEnabled })}
            >
              {settings.medisRemindersEnabled ? 'Erinnerungen an' : 'Erinnerungen aus'}
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={async () => {
                if (!('Notification' in window)) return
                if (Notification.permission === 'granted') return
                await Notification.requestPermission()
              }}
            >
              <Bell size={16} /> System-Hinweis erlauben
            </button>
          </div>
        </div>

        <div className="settings-section" hidden={category !== 'data'}>
          <h3>Backup</h3>
          <p className="settings-help">
            Vollbackup enthält Tage, Settings, Lab-Daten und XP. Zusätzlich kannst du Geräte-Sync nutzen.
          </p>
          <p className="settings-help">
            Letztes Backup: {lastBackupAt
              ? new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(lastBackupAt))
              : 'noch keines'}
          </p>
          <div className="settings-actions">
            <button type="button" className="secondary-button" onClick={onExport}>
              <ChevronDown size={16} /> Backup exportieren
            </button>
            <button type="button" className="secondary-button" onClick={() => importInputRef.current?.click()}>
              <ChevronUp size={16} /> Backup importieren
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={async event => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) await onImport(file)
              }}
            />
          </div>
        </div>

        <div className="settings-section" hidden={category !== 'data'}>
          <h3>Lab-Daten</h3>
          <p className="settings-help">
            Alte Demo-Daten (Medis, Boards, Finanzen) entfernen und den Datenbereich von Lab neu starten. Tages-Einträge bleiben.
          </p>
          <div className="settings-actions">
            <button type="button" className="secondary-button" onClick={onResetLabor}>
              <RotateCcw size={16} /> Lab-Daten zurücksetzen
            </button>
          </div>
        </div>

        <div className="settings-note" hidden={category !== 'data'}>
          <Bell size={18} />
          <p>Benachrichtigungen werden nie ungefragt angefordert. Timer-Hinweise nur mit bestehender Berechtigung. Mit Geräte-Sync laufen Daten nach dem Koppeln automatisch mit.</p>
        </div>
          </div>
        </div>
        <div className="modal-actions"><button type="button" className="primary-button" onClick={onClose}><Check size={17} /> Fertig</button></div>
      </div>
    </div>
  )
}

function safeLocalStorageSetItem(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

export default App
