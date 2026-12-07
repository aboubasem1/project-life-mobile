/** Local-first planning estimates. No AI request or external service required. */
export type CapacityTask = {
  id: string
  title: string
  time?: string
  done?: boolean
  plannedMinutes?: number
  actualMinutes?: number
}
export type PlanningTask = CapacityTask & {
  source: 'anchor' | 'focus' | 'board'
  priority?: 'p1' | 'p2' | 'p3' | 'p4'
}

export function estimateTaskMinutes(title: string): number {
  const text = title.toLowerCase()
  const hours = text.match(/\b(\d+(?:[.,]\d+)?)\s*(?:stunden?|std\.?|h)\b/)
  const minutes = text.match(/\b(\d+)\s*(?:minuten?|min\.?|m)\b/)
  if (hours || minutes) return Math.max(5, Math.min(720, Math.round(
    (hours ? Number(hours[1].replace(',', '.')) * 60 : 0) + (minutes ? Number(minutes[1]) : 0),
  )))
  if (/einrichten|entwickeln|implementier|konfigur|produzier|reparier|umsetz|programmier/.test(text)) return 90
  if (/recherch|analysier|konzept|planen|ausarbeit|training|sport|workout/.test(text)) return 60
  if (/einkauf|besorg|termin|anmeld|antrag|aufräum/.test(text)) return 45
  if (/anruf|telefon|mail|antwort|bestell|überweis|bezahl/.test(text)) return 15
  return 30
}
function validMinutes(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1440
}
export function taskDuration(task: CapacityTask): number {
  return validMinutes(task.plannedMinutes) ? Math.round(task.plannedMinutes) : estimateTaskMinutes(task.title)
}

/** Only explicit, unambiguous date/time syntax is interpreted as planning data. */
export function parsePlanningTime(raw: string | undefined, today: string): { date?: string; start?: number } {
  const value = raw?.trim() ?? ''
  const match = /^(?:(\d{4}-\d{2}-\d{2})(?:[T ](\d{1,2}):(\d{2}))?|(\d{1,2}):(\d{2}))$/.exec(value)
  if (!match) return {}
  const date = match[1] ?? today
  const parsedDate = new Date(date + 'T00:00:00Z')
  if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) return {}
  const hour = match[2] ?? match[4]
  const minute = match[3] ?? match[5]
  if (hour === undefined) return { date }
  const h = Number(hour), m = Number(minute)
  return h < 24 && m < 60 ? { date, start: h * 60 + m } : {}
}

export function assessCapacity(input: {
  date: string
  today: string
  grossMinutes: number
  bufferPercent?: number
  tasks: PlanningTask[]
}) {
  const gross = Number.isFinite(input.grossMinutes) ? Math.max(0, Math.min(1440, input.grossMinutes)) : 360
  const buffer = Number.isFinite(input.bufferPercent) ? Math.max(0, Math.min(90, input.bufferPercent!)) : 20
  const capacityMinutes = Math.floor(gross * (1 - buffer / 100))
  const seen = new Set<string>()
  let plannedMinutes = 0, queueMinutes = 0, completedMinutes = 0, estimatedCount = 0, unassignedCount = 0
  const slots: { id: string; title: string; start: number; end: number }[] = []
  for (const task of input.tasks) {
    if (!task.title.trim() || seen.has(task.id)) continue
    seen.add(task.id)
    const timing = parsePlanningTime(task.time, input.today)
    const scheduled = task.source === 'anchor' || timing.date === input.date
    const queue = task.source === 'focus' && !timing.date && input.date === input.today && !task.done
    if (!scheduled && !queue) continue
    const duration = taskDuration(task)
    if (task.done) {
      if (scheduled) completedMinutes += validMinutes(task.actualMinutes) ? Math.round(task.actualMinutes) : duration
      continue
    }
    if (!validMinutes(task.plannedMinutes)) estimatedCount++
    if (queue) { queueMinutes += duration; unassignedCount++ }
    else plannedMinutes += duration
    if (scheduled && timing.start !== undefined) slots.push({ id: task.id, title: task.title, start: timing.start, end: timing.start + duration })
  }
  slots.sort((a, b) => a.start - b.start)
  const conflicts: { first: string; second: string; minutes: number }[] = []
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length && slots[j].start < slots[i].end; j++) {
      conflicts.push({ first: slots[i].title, second: slots[j].title, minutes: Math.min(slots[i].end, slots[j].end) - slots[j].start })
    }
  }
  const beyondMidnight = slots.filter(slot => slot.end > 1440).map(slot => slot.title)
  const remainingMinutes = Math.max(0, capacityMinutes - completedMinutes)
  const plannedOverMinutes = Math.max(0, plannedMinutes - remainingMinutes)
  const queueOverMinutes = Math.max(0, plannedMinutes + queueMinutes - remainingMinutes)
  const demand = completedMinutes + plannedMinutes + queueMinutes
  const utilization = capacityMinutes ? Math.round(demand / capacityMinutes * 100) : demand ? Infinity : 0
  const status = conflicts.length || beyondMidnight.length || plannedOverMinutes ? 'conflict' : queueOverMinutes || utilization >= 80 ? 'warning' : 'ok'
  return { capacityMinutes, remainingMinutes, plannedMinutes, queueMinutes, completedMinutes, estimatedCount, unassignedCount, plannedOverMinutes, queueOverMinutes, conflicts, beyondMidnight, utilization, status }
}
export type CapacityAssessment = ReturnType<typeof assessCapacity>


export type CapacityMove = {
  id: string
  source: 'focus' | 'board'
  title: string
  from: string
  date: string
  minutes: number
}

/** Suggest date-only moves; never move anchors, fixed times or top priorities. */
export function suggestCapacityMoves(input: {
  date: string
  today: string
  assessment: CapacityAssessment
  tasks: PlanningTask[]
  assessDay: (date: string) => CapacityAssessment
}): { moves: CapacityMove[]; stillOverMinutes: number } {
  const { date, today, assessment, tasks, assessDay } = input
  let stillOverMinutes = assessment.plannedOverMinutes
  const moves: CapacityMove[] = []
  if (date < today || stillOverMinutes === 0) return { moves, stillOverMinutes }

  const seen = new Set<string>()
  const candidates = tasks.filter(task => {
    if (!task.title.trim() || seen.has(task.id)) return false
    seen.add(task.id)
    const timing = parsePlanningTime(task.time, today)
    return task.source !== 'anchor' && !task.done && task.priority !== 'p1'
      && timing.date === date && timing.start === undefined
  })
  const priorityRank = { p1: 1, p2: 2, p3: 3, p4: 4 }
  candidates.sort((a, b) => priorityRank[b.priority ?? 'p3'] - priorityRank[a.priority ?? 'p3']
    || taskDuration(b) - taskDuration(a))

  const days = new Map<string, number>()
  for (const task of candidates) {
    if (stillOverMinutes === 0 || moves.length === 3) break
    const minutes = taskDuration(task)
    for (let offset = 1; offset <= 7; offset++) {
      const day = new Date(date + 'T00:00:00Z')
      day.setUTCDate(day.getUTCDate() + offset)
      const target = day.toISOString().slice(0, 10)
      if (!days.has(target)) {
        const load = assessDay(target)
        days.set(target, load.status === 'conflict' ? 0 : Math.max(0, load.remainingMinutes - load.plannedMinutes))
      }
      const free = days.get(target) ?? 0
      if (free < minutes || task.source === 'anchor') continue
      moves.push({ id: task.id, source: task.source, title: task.title, from: date, date: target, minutes })
      days.set(target, free - minutes)
      stillOverMinutes = Math.max(0, stillOverMinutes - minutes)
      break
    }
  }
  return { moves, stillOverMinutes }
}
