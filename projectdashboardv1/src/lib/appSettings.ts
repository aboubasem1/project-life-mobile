import { LAB_DATA_SECTION_IDS } from './labDataNav'
import { normalizeHabitSchedules } from './habitSchedule'
import type { HabitScheduleMap } from './habitSchedule'
import { normalizeMorningRitualConfig } from './morningGate'
import type { MorningRitualConfig } from './morningGate'
import { defaultAdaptiveLifeConfig, readAdaptiveFromSettings } from './adaptive-core'
import type { AdaptiveLifeConfig } from './adaptive-core'
import { normalizeEveningGateConfig } from './dayClose'
import type { EveningGateConfig } from './dayClose'
import type { DashboardPlusLayout, DashboardPlusSection } from './lab/types'
import { clampNumber } from './appDates'

export type ThemePreference = 'light' | 'dark' | 'system'
type AccentPreference = 'ice' | 'terracotta' | 'sage' | 'ocean' | 'lilac' | 'amber'

export const ACCENT_OPTIONS: Array<{ id: AccentPreference; label: string; swatch: string }> = [
  { id: 'ice', label: 'Ice', swatch: '#CFECF3' },
  { id: 'terracotta', label: 'Terrakotta', swatch: '#c77f6b' },
  { id: 'sage', label: 'Salbei', swatch: '#6f8f7d' },
  { id: 'ocean', label: 'Ozean', swatch: '#6e8db1' },
  { id: 'lilac', label: 'Flieder', swatch: '#a08cb8' },
  { id: 'amber', label: 'Bernstein', swatch: '#b68c4c' },
]

const ACCENT_IDS = ACCENT_OPTIONS.map(option => option.id)
export type RoutineKey =
  | 'breathingDone' | 'coldShower' | 'proteinShake'
  | 'pushupsDone' | 'squatsDone' | 'wallsitDone' | 'plankDone'
  | 'gratitudeDone' | 'focusDone' | 'winnerModeDone'
  | 'journalDone' | 'familyTimeDone'

export type AppSettings = {
  name: string
  theme: ThemePreference
  accent: AccentPreference
  focusMinutes: number
  dailyCapacityMinutes?: number
  proteinGoal: number
  calorieGoal: number
  fatGoal: number
  carbsGoal: number
  fiberGoal: number
  /** For BMI; 0 = nicht gesetzt. */
  heightCm: number
  /** Target weight; 0 = nicht gesetzt. */
  weightGoalKg: number
  /** Optional baseline for progress; 0 = erster gespeicherter Wert. */
  weightStartKg: number
  activeHabits: string[]
  /** Empty / missing = every day. Values 0=Mo … 6=So. */
  habitSchedules: HabitScheduleMap
  dashboardPlusLayout: DashboardPlusLayout
  /** Opt-in: soft Medis reminders when clock matches (no auto permission ask). */
  medisRemindersEnabled: boolean
  /** First open of the day: complete these widgets before Heute. */
  morningGateEnabled: boolean
  morningRitual: MorningRitualConfig
  eveningGate: EveningGateConfig
  adaptive: AdaptiveLifeConfig
}

export const SETTINGS_KEY = 'life-os-v1-settings'

const DEFAULT_ACTIVE_HABITS = ['breathingDone', 'coldShower', 'proteinShake', 'pushupsDone', 'gratitudeDone']

export const DASHBOARD_PLUS_SECTION_IDS = [...LAB_DATA_SECTION_IDS]

const DEFAULT_DASHBOARD_PLUS_LAYOUT: DashboardPlusLayout = {
  order: [...DASHBOARD_PLUS_SECTION_IDS],
  hidden: [],
}

const DEFAULT_SETTINGS: AppSettings = {
  name: '',
  theme: 'system',
  accent: 'ice',
  focusMinutes: 25,
  dailyCapacityMinutes: 360,
  proteinGoal: 150,
  calorieGoal: 3500,
  fatGoal: 70,
  carbsGoal: 250,
  fiberGoal: 30,
  heightCm: 0,
  weightGoalKg: 0,
  weightStartKg: 0,
  activeHabits: DEFAULT_ACTIVE_HABITS,
  habitSchedules: {},
  dashboardPlusLayout: DEFAULT_DASHBOARD_PLUS_LAYOUT,
  medisRemindersEnabled: false,
  morningGateEnabled: true,
  morningRitual: normalizeMorningRitualConfig(undefined),
  eveningGate: normalizeEveningGateConfig(undefined),
  adaptive: defaultAdaptiveLifeConfig(),
}

function normalizeDashboardPlusLayout(raw: unknown): DashboardPlusLayout {
  const candidate = (raw ?? {}) as Partial<DashboardPlusLayout>
  const isSection = (id: unknown): id is DashboardPlusSection =>
    typeof id === 'string' && (DASHBOARD_PLUS_SECTION_IDS as string[]).includes(id)

  const storedOrder = Array.isArray(candidate.order) ? candidate.order.filter(isSection) : []
  const order = [...storedOrder, ...DASHBOARD_PLUS_SECTION_IDS.filter(id => !storedOrder.includes(id))]

  const storedHidden = Array.isArray(candidate.hidden) ? candidate.hidden.filter(isSection) : []
  // Never let every tab be hidden — fall back to "all visible" rather than an unusable Dashboard+.
  const hidden = storedHidden.length >= DASHBOARD_PLUS_SECTION_IDS.length ? [] : storedHidden

  return { order, hidden }
}

export function loadSettings(): AppSettings {
  try {
    const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<AppSettings>
    const theme: ThemePreference = ['light', 'dark', 'system'].includes(stored.theme ?? '')
      ? stored.theme as ThemePreference
      : DEFAULT_SETTINGS.theme

    const accent: AccentPreference = ACCENT_IDS.includes(stored.accent as AccentPreference)
      ? stored.accent as AccentPreference
      : DEFAULT_SETTINGS.accent

    return {
      name: typeof stored.name === 'string' ? stored.name.slice(0, 40) : DEFAULT_SETTINGS.name,
      theme,
      accent,
      focusMinutes: clampNumber(Number(stored.focusMinutes) || DEFAULT_SETTINGS.focusMinutes, 5, 120),
      dailyCapacityMinutes: typeof stored.dailyCapacityMinutes === 'number' && Number.isFinite(stored.dailyCapacityMinutes) ? clampNumber(stored.dailyCapacityMinutes, 0, 1440) : 360,
      proteinGoal: clampNumber(Number(stored.proteinGoal) || DEFAULT_SETTINGS.proteinGoal, 50, 400),
      calorieGoal: clampNumber(Number(stored.calorieGoal) || DEFAULT_SETTINGS.calorieGoal, 1000, 8000),
      fatGoal: clampNumber(Number(stored.fatGoal) || DEFAULT_SETTINGS.fatGoal, 20, 200),
      carbsGoal: clampNumber(Number(stored.carbsGoal) || DEFAULT_SETTINGS.carbsGoal, 50, 500),
      fiberGoal: clampNumber(Number(stored.fiberGoal) || DEFAULT_SETTINGS.fiberGoal, 10, 80),
      heightCm: clampNumber(Number(stored.heightCm) || 0, 0, 250),
      weightGoalKg: clampNumber(Number(stored.weightGoalKg) || 0, 0, 300),
      weightStartKg: clampNumber(Number(stored.weightStartKg) || 0, 0, 300),
      activeHabits: Array.isArray(stored.activeHabits) ? stored.activeHabits : DEFAULT_ACTIVE_HABITS,
      habitSchedules: normalizeHabitSchedules(stored.habitSchedules),
      dashboardPlusLayout: normalizeDashboardPlusLayout(stored.dashboardPlusLayout),
      medisRemindersEnabled: Boolean(stored.medisRemindersEnabled),
      morningGateEnabled: stored.morningGateEnabled !== false,
      morningRitual: normalizeMorningRitualConfig(
        (stored as Partial<AppSettings> & { morningRitual?: Partial<MorningRitualConfig> }).morningRitual,
      ),
      eveningGate: normalizeEveningGateConfig(
        (stored as Partial<AppSettings> & { eveningGate?: Partial<EveningGateConfig> }).eveningGate,
      ),
      adaptive: readAdaptiveFromSettings(stored),
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}
