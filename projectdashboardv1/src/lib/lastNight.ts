import { dateKey, shiftDateKey } from './decision-engine/decisions/task'

const berlinHour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' })

/** True from yesterday 18:00 until today 08:00 in Berlin, whatever the time zone of the device. */
export function isLastNight(createdAt: string, now = new Date()): boolean {
  const at = new Date(createdAt)
  if (Number.isNaN(at.getTime())) return false
  const day = dateKey(at)
  const hour = Number(berlinHour.format(at))
  return (day === shiftDateKey(now, -1) && hour >= 18) || (day === dateKey(now) && hour < 8)
}
