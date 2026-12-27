import { useEffect, useRef, useState } from 'react'
import { useEntries } from '../hooks/useEntries'
import { labDataSectionFromHash, studiosSectionFromHash, entityIdFromHash } from '../lib/routing'
import type { AppAction, LabDataSection, StudiosSection } from '../lib/routing'
import { readDeviceRole, resolveLaunchView } from '../lib/deviceRole'
import type { DeviceRole } from '../lib/deviceRole'
import { getLastBackupAt } from '../lib/storage'
import { loadSyncCredentials } from '../lib/deviceSync'
import type { DeviceSyncCredentials } from '../lib/deviceSync'
import { loadMorningGateSkip, loadMorningRitualProgress } from '../lib/morningGate'
import type { MorningRitualProgress, MorningRitualStepId } from '../lib/morningGate'
import { useLifeOs } from '../hooks/useLifeOs'
import type { CaptureTargetType, Review, ReviewType } from '../lib/lifeos'
import type { DecisionBatch } from '../lib/decision-engine'
import type { JoChangeSession } from '../lib/adaptive-core/jo/system-change'
import type { KnowledgeQueryAnswer } from '../lib/adaptive-core/jo/knowledge-query'
import { loadDailyEvents } from '../lib/dailyEvents'
import type { DailyEvent } from '../lib/dailyEvents'
import { dateKey } from '../lib/appDates'
import { loadSettings } from '../lib/appSettings'
import type { AppSettings } from '../lib/appSettings'
import type { DashboardPlusState } from '../lib/lab/types'
import { loadDashboardPlusState } from '../lib/lab/state'
import type { FocusSession } from '../lib/focusSession'
import { SPLASH_KEY } from './shared'
import type { View, ToastState } from './shared'

export function useAppState() {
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

  return {
    workshopOpen, setWorkshopOpen, entries, syncStatus, isOnline, saveEntry, reloadAll, syncNow,
    role, setRole, view, setView, selectedDate, setSelectedDate, focusOverviewOpen,
    setFocusOverviewOpen, settings, setSettings, dashboardPlus, setDashboardPlus, settingsOpen,
    setSettingsOpen, taskEditor, setTaskEditor, quickAddOpen, setQuickAddOpen, focusSession,
    setFocusSession, toast, setToast, deviceSyncCreds, setDeviceSyncCreds, actionBridgeRef,
    lastBackupAt, setLastBackupAt, splashPhase, setSplashPhase, gatePreview, setGatePreview,
    previewIndex, setPreviewIndex, gateBypass, setGateBypass, gateSkipped, setGateSkipped,
    gateFinale, setGateFinale, reviewStep, setReviewStep, bodyMeasurementTick,
    setBodyMeasurementTick, ritualProgress, setRitualProgress, dailyEvents, setDailyEvents, lifeOs,
    paletteOpen, setPaletteOpen, recentSearches, setRecentSearches, searchTask, setSearchTask,
    phoneMoreOpen, setPhoneMoreOpen, studiosSection, setStudiosSection, captureOpen, setCaptureOpen,
    capturePreset, setCapturePreset, captureTab, setCaptureTab, captureClassifyAs,
    setCaptureClassifyAs, captureMode, setCaptureMode, labDataSection, setLabDataSection,
    joChangeSession, setJoChangeSession, joChangePhase, setJoChangePhase, joKnowledgeAnswer,
    setJoKnowledgeAnswer, lastAppliedHistoryId, setLastAppliedHistoryId, adaptiveDevMode,
    routineSelectorOpen, setRoutineSelectorOpen, eveningGateOpen, setEveningGateOpen,
    privateNotesOpen, setPrivateNotesOpen, privateNotePreset, setPrivateNotePreset,
    privateNoteSavedRef, lastCaptureBatchRef, lifeOsEntityId, setLifeOsEntityId, reviewType,
    setReviewType, reviewDraft, setReviewDraft,
  }
}

export type AppState = ReturnType<typeof useAppState>
