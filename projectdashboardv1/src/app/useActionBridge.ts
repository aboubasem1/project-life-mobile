import { createDefaultEntry } from '../types/DashboardEntry'
import type { DashboardEntry, HabitKey } from '../types/DashboardEntry'
import { navigateLabDataSection } from '../lib/routing'
import type { AppAction } from '../lib/routing'
import { isDeviceSyncEnabled, LIFE_OS_SYNC_EXTRAS_EVENT, pushDeviceSync } from '../lib/deviceSync'
import { appendJournal, formatNoteLine, mergeQuickNote, parseQuickNote } from '../lib/inboundNote'
import { STREAK_HABIT_KEYS } from '../lib/habitDefs'
import { parseQuickAdd } from '../lib/quickAdd'
import { QUICK_NOTE_KEY, loadQuickNote, safeLocalStorageSetItem } from './shared'
import type { AppState } from './useAppState'
import type { AppDerived } from './useAppDerived'
import type { AppEffects } from './useAppEffects'
import type { AppEntryActions } from './useEntryActions'
import type { AppNavigation } from './useAppNavigation'
import type { AppCaptureActions } from './useCaptureActions'

export function useActionBridge(app: AppState & AppDerived & AppEffects & AppEntryActions & AppNavigation & AppCaptureActions) {
  const {
    entries, settings, actionBridgeRef, lifeOs, setRoutineSelectorOpen, today, anchors, anchorsDone,
    anchorMinutes, dayPolicy, showToast, updateEntry, saveEntryForDate, openFocus, navigateTo,
    openUniversalCapture,
  } = app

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
}
