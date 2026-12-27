import {
  BookOpen,
  Brain,
  Coffee,
  Crown,
  Dumbbell,
  Focus,
  Snowflake,
  Sparkles,
  Timer,
  Users,
} from 'lucide-react'
import type { DashboardEntry, HabitKey } from '../types/DashboardEntry'
import type { RoutineKey } from './appSettings'

export type EnergyLevel = NonNullable<DashboardEntry['energyLevel']>

// ── Data from projectbaby ────────────────────────────────────────────────────
export const DEF_TASKS = [
  'Morning Routine abschließen',
  'Training · 45 Min Workout',
  '2L Wasser trinken',
  'Deep Work Block · 90 Min',
  'Supplements einnehmen',
  '3 Todos aus Projekt',
  'Abend-Check-in · Reflektion',
] as const

const LVLS = ['Einstieg', 'Aufbau', 'Übung', 'Rhythmus', 'Konstanz', 'Gefestigt', 'Vertieft', 'Verankert', 'Meisterschaft', 'Souverän'] as const

/** Maps the persisted xp-store level (unbounded) onto the LVLS name ladder. */
export function levelName(level: number): string {
  return LVLS[Math.min(Math.max(level, 1), LVLS.length) - 1]
}

export type HabitDef = {
  id: RoutineKey
  label: string
  category: string
  minutes?: number
  icon: React.ComponentType<{ size?: number }>
}

export const DAILY_HABITS: HabitDef[] = [
  { id: 'breathingDone',   label: '11 Min. Atmung',    category: 'Mind', minutes: 11, icon: Brain    },
  { id: 'coldShower',      label: 'Cold Shower',       category: 'Body', icon: Snowflake },
  { id: 'proteinShake',    label: 'Protein Shake',     category: 'Body', icon: Coffee   },
  { id: 'pushupsDone',     label: '50 Pushups',        category: 'Body', icon: Dumbbell },
  { id: 'squatsDone',      label: '50 Squats',         category: 'Body', icon: Dumbbell },
  { id: 'wallsitDone',     label: '50s Wallsit',       category: 'Body', icon: Timer    },
  { id: 'plankDone',       label: '50s Plank',         category: 'Body', icon: Timer    },
  { id: 'gratitudeDone',   label: 'Dankbarkeit',       category: 'Mind', icon: Sparkles },
  { id: 'focusDone',       label: 'Deep Focus',        category: 'Mind', icon: Focus    },
  { id: 'winnerModeDone',  label: 'Winner Mode',       category: 'Mind', icon: Crown    },
  { id: 'journalDone',     label: 'Journal schreiben', category: 'Mind', icon: BookOpen },
  { id: 'familyTimeDone',  label: 'Familienzeit',      category: 'Main', icon: Users    },
]

export const STREAK_HABIT_KEYS: HabitKey[] = [
  'coldShower', 'proteinShake', 'pushupsDone', 'squatsDone', 'wallsitDone', 'plankDone',
  'gratitudeDone', 'focusDone', 'winnerModeDone', 'journalDone', 'familyTimeDone', 'breathingDone',
]

export const MOODS = ['Sehr schlecht', 'Schlecht', 'Okay', 'Gut', 'Sehr gut']
export const SLEEP_QUALITY = ['Schlecht', 'Okay', 'Gut', 'Sehr gut']
export const SLEEP_DURATION_PRESETS = ['<5h', '6h', '7h', '7.5h', '8h', '>8h']

/** Parse stored sleep labels ("7.5h", "<5h") into hour/minute drafts. */
export function parseSleepDurationParts(raw: string): { hours: string; minutes: string } {
  const value = String(raw ?? '').trim().toLowerCase()
  if (!value) return { hours: '', minutes: '' }
  if (value.startsWith('<')) return { hours: '4', minutes: '30' }
  if (value.startsWith('>')) return { hours: '9', minutes: '0' }
  const match = value.match(/^(\d+(?:[.,]\d+)?)\s*h?$/)
  if (!match) return { hours: '', minutes: '' }
  const total = Number.parseFloat(match[1].replace(',', '.'))
  if (!Number.isFinite(total) || total < 0) return { hours: '', minutes: '' }
  const hours = Math.floor(total)
  const minutes = Math.round((total - hours) * 60)
  return { hours: String(hours), minutes: String(minutes) }
}

export function formatSleepDurationLabel(hours: number, minutes: number): string {
  const safeHours = Math.max(0, Math.min(16, Math.floor(hours)))
  const safeMinutes = Math.max(0, Math.min(59, Math.floor(minutes)))
  if (safeHours === 0 && safeMinutes === 0) return ''
  if (safeMinutes === 0) return `${safeHours}h`
  if (safeMinutes === 30) return `${safeHours}.5h`
  const total = Math.round((safeHours + safeMinutes / 60) * 10) / 10
  return `${total}h`
}
