import { useEffect } from 'react'
import { createDefaultEntry } from '../types/DashboardEntry'
import type { DashboardEntry } from '../types/DashboardEntry'
import { calculateScore } from '../lib/score'
import {
  applyBackupExtras,
  exportBackupBundle,
  importBackupFile,
  mergeEntriesByDate,
  saveAllEntries,
} from '../lib/storage'
import { loadXP, recomputeXPFromEntries } from '../lib/xp-store'
import { saveMorningRitualProgress } from '../lib/morningGate'
import { entryHasMeal, SHAKE_MEAL_ID, syncProteinShakeNutrition } from '../lib/dailyFlow'
import {
  appendDailyEvent,
  buildUndoPatch,
  canUndoEntryPatch,
  canUndoRitualStep,
  capturePreviousValues,
  createEntryPatchEvent,
  createRitualStepEvent,
  loadDailyEvents,
} from '../lib/dailyEvents'
import type { DailyEvent, DailyEventSource, EntryPatchEvent } from '../lib/dailyEvents'
import { clampNumber } from '../lib/appDates'
import { loadSettings } from '../lib/appSettings'
import type { AppSettings, RoutineKey } from '../lib/appSettings'
import { loadDashboardPlusState } from '../lib/lab/state'
import { normalizeAnchorMinutes } from '../lib/focusSession'
import type { AppState } from './useAppState'
import type { AppDerived } from './useAppDerived'
import type { AppEffects } from './useAppEffects'

export function useEntryActions(app: AppState & AppDerived & AppEffects) {
  const {
    entries, saveEntry, reloadAll, settings, setSettings, dashboardPlus, setDashboardPlus,
    setTaskEditor, setQuickAddOpen, focusSession, setFocusSession, setToast, setLastBackupAt,
    setRitualProgress, lifeOs, today, entry, scoreGoals, anchors, anchorsDone, anchorMinutes,
    dayPolicy, showToast,
  } = app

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

  return {
    updateEntry, saveEntryForDate, undoDailyEvent, undoRitualEvent, handleExport, handleImport,
    toggleAnchor, saveTask, quickAddTask, quickAddWeight, quickAddCalories, quickAddWater,
    quickAddProtein, quickAddFat, quickAddCarbs, quickAddFiber, quickAddSteps, deleteTask, moveTask,
    openFocus, finishFocus, resolvedTheme, quickToggleTheme,
  }
}

export type AppEntryActions = ReturnType<typeof useEntryActions>
