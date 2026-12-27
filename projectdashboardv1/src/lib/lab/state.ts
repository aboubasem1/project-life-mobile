import { Droplet, Fish, FlaskConical, Pill, ShoppingBag } from 'lucide-react'
import { LAB_DATA_AREAS } from '../labDataNav'
import { isMedTakenToday } from '../medReminders'
import { parseLifeArea, resolveLifeArea } from '../lifeos'
import type {
  DashboardPlusPriority,
  DashboardPlusSupplement,
  ShoppingIconKey,
  DashboardPlusMedication,
  DashboardPlusBill,
  DashboardPlusBillStatus,
  DashboardPlusState,
  FinanceSummary,
  DashboardPlusListKind,
  DashboardPlusBoard,
  DashboardPlusShoppingItem,
  DashboardPlusTask,
  DashboardPlusGoal,
} from './types'
import { dateKey } from '../appDates'


const PRIORITY_ORDER: DashboardPlusPriority[] = ['p1', 'p2', 'p3', 'p4']

export const PRIORITY_META: Record<DashboardPlusPriority, { label: string; color: string }> = {
  p1: { label: 'P1', color: 'var(--danger)' },
  p2: { label: 'P2', color: 'var(--warning)' },
  p3: { label: 'P3', color: 'var(--blue)' },
  p4: { label: 'P4', color: 'var(--text-muted)' },
}

export function nextPriority(current: DashboardPlusPriority): DashboardPlusPriority {
  const index = PRIORITY_ORDER.indexOf(current)
  return PRIORITY_ORDER[(index + 1) % PRIORITY_ORDER.length]
}

const SUPPLEMENT_ACCENTS = [
  'var(--accent)',
  'var(--sage)',
  'var(--blue)',
  'var(--lilac)',
  'var(--warning)',
] as const

function hashSupplementKey(value: string): number {
  let hash = 0
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) - hash + value.charCodeAt(index)) | 0
  }
  return Math.abs(hash)
}

export function supplementAccent(item: Pick<DashboardPlusSupplement, 'id' | 'name'>, index: number): string {
  const key = item.id || item.name || String(index)
  return SUPPLEMENT_ACCENTS[hashSupplementKey(key) % SUPPLEMENT_ACCENTS.length]
}

export function supplementDaysRemaining(stock: number, dailyUse: number): number | null {
  if (dailyUse <= 0) return null
  return Math.floor(stock / dailyUse)
}

export const SHOPPING_ICON_MAP: Record<ShoppingIconKey, typeof ShoppingBag> = {
  flask: FlaskConical,
  fish: Fish,
  droplet: Droplet,
  pill: Pill,
  bag: ShoppingBag,
}

export function shoppingIconKey(raw: string): ShoppingIconKey {
  const value = raw.trim().toLowerCase()
  if (value === 'flask' || value === 'fish' || value === 'pill' || value === 'bag' || value === 'droplet') return value
  // Legacy emoji / unknown → bag
  return 'bag'
}

export function isMedicationTakenToday(item: DashboardPlusMedication, today: string): boolean {
  return isMedTakenToday(item, today)
}

function normalizeMedication(item: DashboardPlusMedication, today: string): DashboardPlusMedication {
  const doseOptions = Array.isArray(item.doseOptions)
    ? [...new Set(item.doseOptions.map(option => String(option).trim()).filter(Boolean))].slice(0, 8)
    : undefined
  const selectedDose = typeof item.selectedDose === 'string' ? item.selectedDose.trim().slice(0, 40) : ''
  const selectedDoseDate = typeof item.selectedDoseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.selectedDoseDate)
    ? item.selectedDoseDate
    : undefined
  const next: DashboardPlusMedication = {
    ...item,
    ...(doseOptions && doseOptions.length > 0 ? { doseOptions } : {}),
    ...(selectedDose ? { selectedDose } : {}),
    ...(selectedDoseDate ? { selectedDoseDate } : {}),
  }
  if (item.taken && !item.takenDate) {
    return { ...next, takenDate: today, taken: true }
  }
  return next
}

function sumBillAmounts(bills: DashboardPlusBill[]): number {
  return bills.reduce((total, bill) => total + (Number.isFinite(bill.amount) ? bill.amount : 0), 0)
}

export function parseBillDueDate(due: string): string | null {
  const value = String(due ?? '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  return null
}

export function cycleBillStatus(status: DashboardPlusBillStatus): DashboardPlusBillStatus {
  switch (status) {
    case 'open':
      return 'paid'
    case 'paid':
      return 'overdue'
    case 'overdue':
      return 'open'
    default: {
      const _exhaustive: never = status
      return _exhaustive
    }
  }
}

export function createBillDraft(
  kind: 'recurring' | 'open',
  today: string,
  index: number,
): DashboardPlusBill {
  return {
    id: crypto.randomUUID(),
    name: kind === 'recurring' ? 'Neue Fixkosten' : 'Neue Rechnung',
    subtitle: kind === 'recurring' ? 'monatlich' : '',
    amount: 0,
    due: today,
    status: 'open',
    color: SUPPLEMENT_ACCENTS[index % SUPPLEMENT_ACCENTS.length],
  }
}

export function deriveFinanceSummary(finances: DashboardPlusState['finances']): FinanceSummary {
  const unpaidOpen = finances.openBills.filter(bill => bill.status === 'open')
  const overdueBills = [...finances.recurring, ...finances.openBills].filter(bill => bill.status === 'overdue')
  const monthlyFixed = sumBillAmounts(finances.recurring)
  const openSum = sumBillAmounts(unpaidOpen)
  const overdueSum = sumBillAmounts(overdueBills)
  const pressure = monthlyFixed > 0
    ? Math.round(((openSum + overdueSum) / monthlyFixed) * 100)
    : 0

  const nextCandidates = [...finances.recurring, ...finances.openBills]
    .filter(bill => bill.status === 'open' || bill.status === 'overdue')
    .map(bill => {
      const due = parseBillDueDate(bill.due)
      return due ? { name: bill.name || 'Rechnung', due, amount: bill.amount } : null
    })
    .filter((item): item is { name: string; due: string; amount: number } => Boolean(item))
    .sort((a, b) => a.due.localeCompare(b.due))
  const nextDue = nextCandidates[0] ?? null

  const hints: string[] = []
  if (overdueBills.length > 0) {
    hints.push(
      overdueBills.length === 1
        ? 'Eine Rechnung ist überfällig — zuerst klären, dann weiterplanen.'
        : `${overdueBills.length} Rechnungen sind überfällig — ruhig abarbeiten, bevor Neues dazukommt.`,
    )
  }
  if (monthlyFixed > 0 && openSum + overdueSum > monthlyFixed * 0.45) {
    hints.push('Offene Beträge sind relativ hoch zum Monatsfix — kurz priorisieren.')
  }

  return {
    monthlyFixed,
    recurringCount: finances.recurring.length,
    openSum,
    openCount: unpaidOpen.length,
    overdueSum,
    overdueCount: overdueBills.length,
    pressure,
    nextDue,
    hints: hints.slice(0, 2),
  }
}

export function billStatusLabel(status: DashboardPlusBillStatus): string {
  switch (status) {
    case 'paid':
      return 'Bezahlt'
    case 'open':
      return 'Offen'
    case 'overdue':
      return 'Überfällig'
    default: {
      const _exhaustive: never = status
      return _exhaustive
    }
  }
}

export const LIST_KIND_LABELS: Record<DashboardPlusListKind, string> = {
  pack: 'Packliste',
  wishlist: 'Wunschliste',
  books: 'Bücher',
  recipes: 'Rezepte',
  custom: 'Liste',
}

export const DASHBOARD_PLUS_TABS = LAB_DATA_AREAS
export const DASHBOARD_PLUS_KEY = 'life-os-v1-dashboard-plus'

export function createDashboardPlusSeed(): DashboardPlusState {
  return {
    overview: {
      dateLabel: new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date()),
      syncStatus: 'Lokal',
      syncTime: '',
      score: 0,
      habits: 0,
      todos: 0,
      projects: 0,
    },
    focusTodos: [],
    supplements: [],
    medications: [],
    goals: [],
    boards: [
      { id: 'personal', label: 'Personal', count: 0, tasks: [] },
      { id: 'work', label: 'Arbeit', count: 0, tasks: [] },
      { id: 'health', label: 'Health', count: 0, tasks: [] },
    ],
    shopping: { total: 0, items: [] },
    lists: [
      { id: 'pack', title: 'Packliste', kind: 'pack', items: [] },
      { id: 'wishlist', title: 'Wunschliste', kind: 'wishlist', items: [] },
    ],
    stats: {
      average: 0,
      best: 0,
      rhythm: 0,
      weight: 0,
      weeklyBars: [0, 0, 0, 0, 0, 0, 0],
      heatmap: [],
      projects: [],
    },
    finances: {
      monthlyFixed: 0,
      open: 0,
      overdue: 0,
      recurring: [],
      openBills: [],
    },
  }
}

export function syncBoardCounts(boards: DashboardPlusBoard[]): DashboardPlusBoard[] {
  return boards.map(board => ({
    ...board,
    count: board.tasks.filter(task => !task.done).length,
  }))
}

function stripEmojis(value: string): string {
  return value
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\uFE0F/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function normalizeShoppingItem(item: DashboardPlusShoppingItem): DashboardPlusShoppingItem {
  const legacyMap: Record<string, ShoppingIconKey> = {
    '🧪': 'flask',
    '🐟': 'fish',
    '💊': 'pill',
    '💧': 'droplet',
  }
  const mapped = legacyMap[item.icon] ?? shoppingIconKey(String(item.icon))
  return {
    ...item,
    icon: mapped,
    name: stripEmojis(item.name),
    note: stripEmojis(item.note),
  }
}

// Every array below is rendered with a direct .map() in DashboardPlusView, so
// persisted state that predates a field (or was hand-edited into a bad shape)
// must never reach render as anything but a same-shaped array — otherwise a
// single stale/missing field crashes the whole view (e.g. an unknown
// shopping-item icon, or a field from before it existed in the schema).
// PriorityBadge does PRIORITY_META[priority] with no fallback, so any task
// persisted under the pre-Phase-2 scheme ('red'/'orange'/'blue') or otherwise
// invalid crashes the Todos tab the instant it renders.
function normalizeTaskPriority(task: DashboardPlusTask): DashboardPlusTask {
  const legacyPriority: Record<string, DashboardPlusPriority> = {
    red: 'p1',
    orange: 'p2',
    blue: 'p3',
  }
  const raw = task.priority as string
  const mapped = (legacyPriority[raw] ?? raw) as DashboardPlusPriority
  return {
    ...(PRIORITY_ORDER.includes(mapped) ? { ...task, priority: mapped } : { ...task, priority: 'p3' }),
    lifeArea: parseLifeArea(task.lifeArea),
  }
}

export function resolveDashboardTaskArea(
  task: DashboardPlusTask,
  board: DashboardPlusBoard | undefined,
  goals: DashboardPlusGoal[],
) {
  const goal = board?.goalId ? goals.find(item => item.id === board.goalId) : undefined
  return resolveLifeArea({ explicit: task.lifeArea, project: board, goal })
}

function normalizeDashboardPlusState(parsed: Partial<DashboardPlusState> | null | undefined): DashboardPlusState {
  const seed = createDashboardPlusSeed()
  if (!parsed || typeof parsed !== 'object' || !parsed.overview) return seed

  return {
    overview: { ...seed.overview, ...parsed.overview },
    focusTodos: Array.isArray(parsed.focusTodos) ? parsed.focusTodos.map(normalizeTaskPriority) : seed.focusTodos,
    supplements: Array.isArray(parsed.supplements) ? parsed.supplements : seed.supplements,
    medications: Array.isArray(parsed.medications)
      ? parsed.medications.map(item => normalizeMedication(item, dateKey(new Date())))
      : seed.medications,
    goals: Array.isArray(parsed.goals) ? parsed.goals.map(goal => ({
      ...goal,
      checkIns: Array.isArray(goal.checkIns) ? goal.checkIns : [],
      lifeArea: parseLifeArea(goal.lifeArea),
    })) : seed.goals,
    boards: Array.isArray(parsed.boards)
      ? syncBoardCounts(parsed.boards.map(board => ({
        ...board,
        lifeArea: parseLifeArea(board.lifeArea),
        tasks: Array.isArray(board.tasks) ? board.tasks.map(normalizeTaskPriority) : [],
        milestones: Array.isArray(board.milestones) ? board.milestones : [],
      })))
      : seed.boards,
    shopping: {
      total: typeof parsed.shopping?.total === 'number' ? parsed.shopping.total : seed.shopping.total,
      items: Array.isArray(parsed.shopping?.items)
        ? parsed.shopping.items.map(item => normalizeShoppingItem({
          ...item,
          icon: typeof item.icon === 'string' ? item.icon : 'flask',
        }))
        : seed.shopping.items,
    },
    lists: Array.isArray(parsed.lists) && parsed.lists.length > 0
      ? parsed.lists.map(list => ({
        id: String(list.id || crypto.randomUUID()),
        title: String(list.title || 'Liste'),
        kind: (['pack', 'wishlist', 'books', 'recipes', 'custom'] as const).includes(list.kind as DashboardPlusListKind)
          ? list.kind as DashboardPlusListKind
          : 'custom',
        items: Array.isArray(list.items)
          ? list.items.map(item => ({
            id: String(item.id || crypto.randomUUID()),
            title: String(item.title || ''),
            note: String(item.note || ''),
            done: Boolean(item.done),
          }))
          : [],
      }))
      : seed.lists,
    stats: {
      ...seed.stats,
      ...parsed.stats,
      weeklyBars: Array.isArray(parsed.stats?.weeklyBars) ? parsed.stats.weeklyBars : seed.stats.weeklyBars,
      heatmap: Array.isArray(parsed.stats?.heatmap) ? parsed.stats.heatmap : seed.stats.heatmap,
      projects: Array.isArray(parsed.stats?.projects) ? parsed.stats.projects : seed.stats.projects,
    },
    finances: {
      ...seed.finances,
      ...parsed.finances,
      recurring: Array.isArray(parsed.finances?.recurring) ? parsed.finances.recurring : seed.finances.recurring,
      openBills: Array.isArray(parsed.finances?.openBills) ? parsed.finances.openBills : seed.finances.openBills,
    },
  }
}

export function loadDashboardPlusState(): DashboardPlusState {
  try {
    const stored = localStorage.getItem(DASHBOARD_PLUS_KEY)
    if (!stored) return createDashboardPlusSeed()
    const parsed = JSON.parse(stored) as Partial<DashboardPlusState>
    return normalizeDashboardPlusState(parsed)
  } catch {
    return createDashboardPlusSeed()
  }
}
