import { ChevronLeft, Cloud, Search, Settings } from 'lucide-react'
import { CapacityPanel } from '../components/CapacityPanel'
import { isProgressHubView, navigateHash, navigateLabDataSection } from '../lib/routing'
import { markRitualStepDone } from '../lib/morningGate'
import {
  completeReview,
  createConnectorInstance,
  createId,
  emitDomainEvent,
  hashSecret,
  nowIso,
  relatedIds,
  refreshDecisionStatus,
  upsertRelation,
  lifeAreaTransitionEvents,
} from '../lib/lifeos'
import type { Decision, DomainEventType, KnowledgeItem } from '../lib/lifeos'
import { YoLauncher } from '../views/lifeos/YoLauncher'
import { FocusHome } from '../views/lifeos/FocusHome'
import { StudiosView } from '../views/lifeos/StudiosView'
import { saveJoStyle } from '../lib/jo-chat'
import { localPriority } from '../lib/generationalRun/logic'
import { GenerationalRunView } from '../views/lifeos/GenerationalRunView'
import { DecisionView } from '../views/lifeos/DecisionView'
import { GoalDetailView } from '../views/lifeos/GoalDetailView'
import { InboxView } from '../views/lifeos/InboxView'
import { InsightsView } from '../views/lifeos/InsightsView'
import { IntegrationsView } from '../views/lifeos/IntegrationsView'
import { KnowledgeView } from '../views/lifeos/KnowledgeView'
import { applyPublishedKnowledge } from '../lib/reels'
import { ProjectDetailView } from '../views/lifeos/ProjectDetailView'
import { ReviewView } from '../views/lifeos/ReviewView'
import { SignalsView } from '../views/lifeos/SignalsView'
import { deleteLifeOsItem } from '../lib/lifeos/deletions'
import { ProgressHubNav } from '../components/ProgressHubNav'
import { defaultAdaptiveLifeConfig, labUiClassNames } from '../lib/adaptive-core'
import { appendDailyEvent, createRitualStepEvent } from '../lib/dailyEvents'
import { greeting, formatLongDate } from '../lib/appDates'
import { isMedicationTakenToday } from '../lib/lab/state'
import { IconButton } from '../components/ui'
import { TodayView } from '../views/TodayView'
import { PlanView } from '../views/PlanView'
import { CheckinView } from '../views/CheckinView'
import { ProgressView } from '../views/ProgressView'
import { DashboardPlusView } from '../views/DashboardPlusView'
import { storageStatusLabel } from './shared'
import type { AppController } from './useApp'

export function AppMain({ app }: { app: AppController }) {
  const {
    setWorkshopOpen, entries, syncStatus, isOnline, view, selectedDate, setSelectedDate,
    setFocusOverviewOpen, settings, setSettings, dashboardPlus, setDashboardPlus, setSettingsOpen,
    setTaskEditor, deviceSyncCreds, gateSkipped, setRitualProgress, dailyEvents, lifeOs,
    setPaletteOpen, searchTask, studiosSection, captureOpen, captureTab, labDataSection,
    setLabDataSection, setRoutineSelectorOpen, setEveningGateOpen, lifeOsEntityId, setLifeOsEntityId,
    reviewType, setReviewType, reviewDraft, setReviewDraft, today, entry, scoreGoals, anchors,
    anchorsDone, anchorMinutes, selectedCapacity, todayCapacity, applyCapacityMove, dayPolicy,
    ritualSteps, settledSteps, resumeMorning, ritualHeuteLock, focusHomeVisible, streakByKey,
    laborLive, laborStats, areaGlance, showToast, updateEntry, undoDailyEvent, undoRitualEvent,
    toggleAnchor, deleteTask, moveTask, openFocus, currentViewLabel, navigateTo,
    openUniversalCapture, handleLabQuickAction, handleConvertCapture, startReview, refreshInsights,
    exportTaskToCalendar,
  } = app

  return (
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
  )
}
