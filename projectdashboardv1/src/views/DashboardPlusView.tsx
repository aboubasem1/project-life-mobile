import {
  useEffect,
  useRef,
  useMemo,
  useState,
} from 'react'
import type {
  Dispatch,
  SetStateAction,
} from 'react'
import {
  AlertCircle,
  Check,
  ChevronLeft,
  Circle,
  CreditCard,
  LayoutGrid,
  Plus,
  Receipt,
  Search,
  ShoppingBag,
  Trash2,
} from 'lucide-react'
import { SwipeableRow } from '../components/SwipeableRow'
import { ContextMenu } from '../components/ContextMenu'
import type { ContextMenuItem } from '../components/ContextMenu'
import { suggestCapacityMoves } from '../lib/timeCapacity'
import type {
  CapacityAssessment,
  CapacityMove,
} from '../lib/timeCapacity'
import { CapacityPanel } from '../components/CapacityPanel'
import {
  deriveLaborOverview,
  deriveLaborStats,
  smartLaborHints,
} from '../lib/laborLive'
import { searchLabor } from '../lib/laborSearch'
import type { LabDataSection } from '../lib/routing'
import { contextLineForSection } from '../lib/labDataNav'
import type { LabDataQuickAction } from '../lib/labDataNav'
import {
  groupByResolvedArea,
  matchesAreaFilter,
  resolveLifeArea,
} from '../lib/lifeos'
import type { AreaFilter } from '../lib/lifeos'
import {
  LifeAreaFilter,
  LifeAreaMark,
  LifeAreaSelect,
} from './lifeos/lifeosUi'
import { LabDataMobileChrome } from '../components/lab/LabDataMobileChrome'
import {
  clampNumber,
  daysUntil,
  plural,
} from '../lib/appDates'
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
} from '../lib/lab/types'
import {
  isMedicationTakenToday,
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
} from '../lib/lab/state'
import {
  SectionTitle,
  ProgressRing,
  PriorityBadge,
  ShoppingItemIcon,
} from '../components/ui'
import { TaskDurationField } from '../components/TaskEditor'
export function DashboardPlusView({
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
