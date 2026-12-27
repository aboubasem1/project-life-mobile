import { navigateLabDataSection } from '../lib/routing'
import { normalizeMorningRitualConfig } from '../lib/morningGate'
import type { MorningRitualConfig } from '../lib/morningGate'
import {
  decideCaptureInput,
  previewFromBatch,
  recordDecisionAudits,
  resolveDecisionFlags,
} from '../lib/decision-engine'
import { CaptureSheet } from '../views/lifeos/CaptureSheet'
import { ChangePreviewSheet } from '../components/ChangePreviewSheet'
import { CommandPalette } from '../views/lifeos/CommandPalette'
import { RoutineModeSelector } from '../components/RoutineModeSelector'
import { readAdaptiveFromSettings } from '../lib/adaptive-core'
import {
  commitSystemChange,
  tryOpenSystemChange,
  undoSystemChange,
} from '../lib/adaptive-core/jo/system-change'
import { tryAnswerKnowledgeQuery } from '../lib/adaptive-core/jo/knowledge-query'
import { KnowledgeAnswerSheet } from '../components/KnowledgeAnswerSheet'
import { normalizeEveningGateConfig } from '../lib/dayClose'
import type { AppSettings } from '../lib/appSettings'
import { createDashboardPlusSeed } from '../lib/lab/state'
import { Workshop } from '../components/Workshop'
import { TaskEditor } from '../components/TaskEditor'
import { QuickAddModal } from '../components/QuickAddModal'
import { FocusModal } from '../components/FocusModal'
import { SettingsModal } from '../components/SettingsModal'
import type { AppController } from './useApp'

export function AppDialogs({ app }: { app: AppController }) {
  const {
    workshopOpen, setWorkshopOpen, syncNow, settings, setSettings, dashboardPlus, setDashboardPlus,
    settingsOpen, setSettingsOpen, taskEditor, setTaskEditor, quickAddOpen, setQuickAddOpen,
    focusSession, setFocusSession, toast, setToast, deviceSyncCreds, setDeviceSyncCreds,
    lastBackupAt, setGatePreview, setPreviewIndex, setGateBypass, lifeOs, paletteOpen,
    setPaletteOpen, recentSearches, setRecentSearches, setSearchTask, captureOpen, setCaptureOpen,
    capturePreset, setCapturePreset, captureTab, captureClassifyAs, setCaptureClassifyAs,
    captureMode, setCaptureMode, setLabDataSection, joChangeSession, setJoChangeSession,
    joChangePhase, setJoChangePhase, joKnowledgeAnswer, setJoKnowledgeAnswer, lastAppliedHistoryId,
    setLastAppliedHistoryId, adaptiveDevMode, routineSelectorOpen, setRoutineSelectorOpen,
    eveningGateOpen, setEveningGateOpen, privateNotesOpen, lastCaptureBatchRef, resumeMorning,
    showMorningGate, showToast, handleExport, handleImport, saveTask, quickAddTask, quickAddWeight,
    quickAddCalories, quickAddWater, quickAddProtein, quickAddFat, quickAddCarbs, quickAddFiber,
    quickAddSteps, finishFocus, navigateTo, openUniversalCapture, captureDecisionContext,
    handleLifeOsCapture, openPrivateNotes, exportTaskToCalendar,
  } = app

  return (
    <>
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
    </>
  )
}
