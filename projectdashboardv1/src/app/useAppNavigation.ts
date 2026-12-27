import { navigateHash, navigateHashWithId, navigateLabDataSection, VIEW_LABELS } from '../lib/routing'
import { viewForSurface } from '../lib/deviceRole'
import type { DeviceSurface } from '../lib/deviceRole'
import type { LabDataQuickAction } from '../lib/labDataNav'
import type { CaptureTargetType } from '../lib/lifeos'
import { defaultRoutineMeals } from '../lib/decision-engine'
import { SHAKE_MEAL_ID } from '../lib/dailyFlow'
import type { View } from './shared'
import type { AppState } from './useAppState'
import type { AppDerived } from './useAppDerived'
import type { AppEffects } from './useAppEffects'
import type { AppEntryActions } from './useEntryActions'

export function useAppNavigation(app: AppState & AppDerived & AppEffects & AppEntryActions) {
  const {
    view, setView, selectedDate, setSelectedDate, setFocusOverviewOpen, settings, dashboardPlus,
    setSettingsOpen, setSearchTask, setPhoneMoreOpen, setCaptureOpen, setCapturePreset,
    setCaptureTab, setCaptureClassifyAs, captureMode, setCaptureMode, setLifeOsEntityId, today,
  } = app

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

  return {
    currentViewLabel, navigateTo, openSurface, openUniversalCapture, handleLabQuickAction,
    captureDecisionContext,
  }
}

export type AppNavigation = ReturnType<typeof useAppNavigation>
