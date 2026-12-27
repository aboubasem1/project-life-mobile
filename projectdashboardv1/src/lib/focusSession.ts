import type { RoutineKey } from './appSettings'
import { clampNumber } from './appDates'


export type FocusSession = {
  title: string
  minutes: number
  taskIndex?: number
  routineKey?: RoutineKey
}

export const TASK_FOCUS_DURATIONS = [10, 15, 25, 45, 60] as const

export function normalizeAnchorMinutes(
  minutes: unknown,
  length: number,
  fallback: number,
): number[] {
  const raw = Array.isArray(minutes) ? minutes : []
  const safeFallback = clampNumber(Number(fallback) || 25, 5, 120)
  return Array.from({ length }, (_, index) => {
    const value = Number(raw[index])
    return Number.isFinite(value) && value >= 5 ? clampNumber(value, 5, 120) : safeFallback
  })
}
