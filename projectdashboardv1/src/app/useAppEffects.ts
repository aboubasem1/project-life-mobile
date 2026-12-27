import { useEffect, useRef } from 'react'
import {
  hashFromView,
  hashPathOnly,
  labDataSectionFromHash,
  navigateHash,
  studiosSectionFromHash,
  takeAppActionFromLocation,
  viewFromHash,
  entityIdFromHash,
} from '../lib/routing'
import { PHONE_MAX_WIDTH_PX } from '../lib/deviceRole'
import {
  isDeviceSyncEnabled,
  LIFE_OS_SYNC_EXTRAS_EVENT,
  loadSyncCredentials,
  remoteApplyGenerationNow,
  pushDeviceSync,
} from '../lib/deviceSync'
import { dueMedicationReminders, reminderStorageKey } from '../lib/medReminders'
import {
  MORNING_RITUAL_PROGRESS_KEY,
  loadMorningGateSkip,
  loadMorningRitualProgress,
  saveMorningRitualProgress,
} from '../lib/morningGate'
import { delayedPush } from '../lib/delayedPush'
import { LIFE_OS_CHANGE_EVENT } from '../lib/lifeos'
import { LIFE_OS_DAILY_EVENTS_EVENT, DAILY_EVENTS_KEY, loadDailyEvents } from '../lib/dailyEvents'
import { loadSettings, SETTINGS_KEY } from '../lib/appSettings'
import { loadDashboardPlusState, DASHBOARD_PLUS_KEY } from '../lib/lab/state'
import { SPLASH_KEY, shouldBypassMorningGate, safeLocalStorageSetItem } from './shared'
import type { AppState } from './useAppState'
import type { AppDerived } from './useAppDerived'

export function useAppEffects(app: AppState & AppDerived) {
  const {
    setRole, view, setView, settings, setSettings, dashboardPlus, setDashboardPlus, toast, setToast,
    setDeviceSyncCreds, actionBridgeRef, splashPhase, setSplashPhase, setGateBypass, setGateSkipped,
    setGateFinale, setReviewStep, setBodyMeasurementTick, ritualProgress, setRitualProgress,
    setDailyEvents, setPaletteOpen, setStudiosSection, setLabDataSection, setLifeOsEntityId, today,
  } = app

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
  }, [actionBridgeRef, setGateBypass, setLabDataSection, setLifeOsEntityId, setStudiosSection, setView])

  useEffect(() => {
    const media = window.matchMedia(`(max-width: ${PHONE_MAX_WIDTH_PX}px)`)
    const apply = () => setRole(media.matches ? 'phone' : 'desktop')
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [setRole])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setPaletteOpen])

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
  }, [today, setBodyMeasurementTick, setDailyEvents, setDashboardPlus, setDeviceSyncCreds, setRitualProgress, setSettings])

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
  }, [splashPhase, today, setSplashPhase])

  const dismissSplash = () => {
    if (splashPhase === 'visible') setSplashPhase('leaving')
  }

  useEffect(() => {
    setGateSkipped(loadMorningGateSkip(today))
    setRitualProgress(loadMorningRitualProgress(today))
    setGateFinale(false)
    setReviewStep(null)
  }, [today, setGateFinale, setGateSkipped, setReviewStep, setRitualProgress])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), toast.actionLabel ? 6000 : 4200)
    return () => window.clearTimeout(timer)
  }, [toast, setToast])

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
  }, [settings.medisRemindersEnabled, dashboardPlus.medications, today, setToast])

  return { dismissSplash, showToast }
}

export type AppEffects = ReturnType<typeof useAppEffects>
