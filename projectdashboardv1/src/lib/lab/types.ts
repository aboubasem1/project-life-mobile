import type { LabDataSection } from '../routing'
import type { LifeAreaKey } from '../lifeos'


export type DashboardPlusLayout = {
  order: DashboardPlusSection[]
  hidden: DashboardPlusSection[]
}

export type DashboardPlusPriority = 'p1' | 'p2' | 'p3' | 'p4'

export type DashboardPlusTask = {
  id: string
  title: string
  tag: string
  time: string
  done: boolean
  priority: DashboardPlusPriority
  plannedMinutes?: number
  actualMinutes?: number
  lifeArea?: LifeAreaKey
}

export type DashboardPlusSupplement = {
  id: string
  name: string
  brand: string
  stock: number
  unit: string
  dailyUse: number
  dailyUnit: string
  /** Legacy / optional — accent is derived in UI from id/name */
  color?: string
}

type ProjectStatus = 'active' | 'paused' | 'done' | 'archived'

type ProjectMilestone = { id: string; title: string; done: boolean; due?: string }

export type DashboardPlusBoard = {
  id: string
  label: string
  count: number
  tasks: DashboardPlusTask[]
  description?: string
  outcome?: string
  status?: ProjectStatus
  priority?: DashboardPlusPriority
  startDate?: string
  targetDate?: string
  nextAction?: string
  nextActionTaskId?: string
  milestones?: ProjectMilestone[]
  goalId?: string
  lastActivityAt?: string
  lifeArea?: LifeAreaKey
}

export type ShoppingIconKey = 'flask' | 'fish' | 'pill' | 'bag' | 'droplet'

export type DashboardPlusShoppingItem = {
  id: string
  /** Semantic icon key — never an emoji */
  icon: ShoppingIconKey | string
  name: string
  note: string
  price: number
  done: boolean
  lowStock?: boolean
}

export type DashboardPlusBillStatus = 'paid' | 'open' | 'overdue'

export type DashboardPlusBill = {
  id: string
  name: string
  subtitle: string
  amount: number
  due: string
  status: DashboardPlusBillStatus
  color: string
}

export type DashboardPlusMedication = {
  id: string
  name: string
  dosage: string
  time: string
  notes: string
  effect: string
  sideEffects: string
  /** @deprecated use takenDate — kept for seed/legacy */
  taken: boolean
  /** YYYY-MM-DD when taken; cleared after midnight by comparing to today */
  takenDate?: string
  /** Soft reminder at `time` when settings.medisRemindersEnabled */
  remind?: boolean
  color: string
  /** Explicit configured doses. Never inferred. */
  doseOptions?: string[]
  selectedDose?: string
  selectedDoseDate?: string
}

export type DashboardPlusGoalTimeframe = 'Jahr' | 'Quartal' | 'Monat' | 'Woche'

type GoalCheckIn = { id: string; at: string; note: string; value?: number }

export type DashboardPlusGoal = {
  id: string
  title: string
  timeframe: DashboardPlusGoalTimeframe
  percent: number
  dueDate: string
  color: string
  description?: string
  outcome?: string
  metric?: string
  target?: number
  current?: number
  unit?: string
  status?: 'active' | 'paused' | 'done' | 'dropped'
  checkIns?: GoalCheckIn[]
  lifeArea?: LifeAreaKey
}

export type FinanceSummary = {
  monthlyFixed: number
  recurringCount: number
  openSum: number
  openCount: number
  overdueSum: number
  overdueCount: number
  pressure: number
  nextDue: { name: string; due: string; amount: number } | null
  hints: string[]
}

export type DashboardPlusListKind = 'pack' | 'wishlist' | 'books' | 'recipes' | 'custom'

export type DashboardPlusListItem = {
  id: string
  title: string
  note: string
  done: boolean
}

export type DashboardPlusList = {
  id: string
  title: string
  kind: DashboardPlusListKind
  items: DashboardPlusListItem[]
}

export type DashboardPlusState = {
  overview: {
    dateLabel: string
    syncStatus: string
    syncTime: string
    score: number
    habits: number
    todos: number
    projects: number
  }
  focusTodos: DashboardPlusTask[]
  supplements: DashboardPlusSupplement[]
  medications: DashboardPlusMedication[]
  goals: DashboardPlusGoal[]
  boards: DashboardPlusBoard[]
  shopping: {
    total: number
    items: DashboardPlusShoppingItem[]
  }
  lists: DashboardPlusList[]
  stats: {
    average: number
    best: number
    rhythm: number
    weight: number
    weeklyBars: number[]
    heatmap: number[]
    projects: Array<{ id: string; name: string; percent: number; color: string }>
  }
  finances: {
    monthlyFixed: number
    open: number
    overdue: number
    recurring: DashboardPlusBill[]
    openBills: DashboardPlusBill[]
  }
}

export type DashboardPlusSection = LabDataSection
