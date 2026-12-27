import { navigateLabDataSection } from '../lib/routing'
import { shareOrDownloadIcs } from '../lib/ics'
import { saveMorningRitualProgress } from '../lib/morningGate'
import {
  applyConvertResult,
  buildDeterministicInsights,
  convertCapture,
  createCapture,
  createReviewDraft,
  emitDomainEvent,
  interpretInsights,
  periodForReviewType,
  refreshDecisionStatus,
} from '../lib/lifeos'
import type { CaptureTargetType, Insight, LifeAreaKey, ReviewType } from '../lib/lifeos'
import { applyConvertToDashboard } from '../lib/lifeos/dashboardBridge'
import {
  applyDecisionBatch,
  batchFromPreview,
  decideCaptureInput,
  previewFromBatch,
  recordDecisionAudits,
  rememberExecutedKeys,
  resolveDecisionFlags,
} from '../lib/decision-engine'
import { deleteLifeOsItem } from '../lib/lifeos/deletions'
import { createBillDraft } from '../lib/lab/state'
import type { AppState } from './useAppState'
import type { AppDerived } from './useAppDerived'
import type { AppEffects } from './useAppEffects'
import type { AppEntryActions } from './useEntryActions'
import type { AppNavigation } from './useAppNavigation'

export function useCaptureActions(app: AppState & AppDerived & AppEffects & AppEntryActions & AppNavigation) {
  const {
    setView, dashboardPlus, setDashboardPlus, setRitualProgress, lifeOs, setCapturePreset,
    setCaptureClassifyAs, setCaptureMode, setPrivateNotesOpen, setPrivateNotePreset,
    privateNoteSavedRef, lastCaptureBatchRef, reviewType, setReviewType, setReviewDraft, today,
    entry, showToast, updateEntry, navigateTo, captureDecisionContext,
  } = app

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

  return {
    commitLifeOsCapture, handleLifeOsCapture, openPrivateNotes, handleConvertCapture, startReview,
    refreshInsights, exportTaskToCalendar,
  }
}

export type AppCaptureActions = ReturnType<typeof useCaptureActions>
