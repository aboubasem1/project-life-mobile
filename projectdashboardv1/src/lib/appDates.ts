

export function dateKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function fromDateKey(key: string): Date {
  return new Date(`${key}T12:00:00`)
}

export function addDays(key: string, amount: number): string {
  const date = fromDateKey(key)
  date.setDate(date.getDate() + amount)
  return dateKey(date)
}

export function daysUntil(targetKey: string, todayKey: string): number {
  const ms = fromDateKey(targetKey).getTime() - fromDateKey(todayKey).getTime()
  return Math.round(ms / 86_400_000)
}

export function formatLongDate(key: string): string {
  return new Intl.DateTimeFormat('de-DE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(fromDateKey(key))
}

export function formatShortDate(key: string): string {
  return new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
  }).format(fromDateKey(key))
}

export function formatShortWeekday(key: string): string {
  return new Intl.DateTimeFormat('de-DE', { weekday: 'short' })
    .format(fromDateKey(key))
    .replace('.', '')
}

export function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 11) return 'Guten Morgen'
  if (hour < 18) return 'Guten Tag'
  return 'Guten Abend'
}

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function plural(count: number, singular: string, pluralWord: string): string {
  return count === 1 ? singular : pluralWord
}
