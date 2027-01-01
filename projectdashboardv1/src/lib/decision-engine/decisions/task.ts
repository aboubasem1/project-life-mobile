import type { DecisionContext, DecisionEntities, ProjectRef } from '../types.js'

const DUE_WORDS: Array<{ re: RegExp; days: number }> = [
  { re: /\bmorgen\b/i, days: 1 },
  // No leading \b: JavaScript does not count "ü" as a word character.
  { re: /übermorgen\b/i, days: 2 },
]

const HIGH_PRIORITY = /\b(dringend|sofort|p1|claims?|deadline|fertig\s+machen)\b/i

export function dateKey(at: Date, timeZone = 'Europe/Berlin'): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at)
}

export function shiftDateKey(base: Date, days: number, timeZone = 'Europe/Berlin'): string {
  // Calendar days, not 24-hour steps, so clock changes cannot move the date.
  return new Date(Date.parse(dateKey(base, timeZone)) + days * 86_400_000).toISOString().slice(0, 10)
}

const WEEKDAYS = ['sonntag', 'montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag']
const WEEKDAY = /(?<!\p{L})(?:(\p{L}+)\s+)?(sonntag|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonnabend)(?:früh|morgen|vormittag|mittag|nachmittag|abend)?(?!\p{L})/giu
// "nächsten Freitag" is used for two different weeks, the others are past or repeated days.
const UNCLEAR_BEFORE_DAY = /^(?:nächste[nrms]?|übernächste[nrms]?|letzte[nrms]?|vorige[nrms]?|vergangene[nrms]?|jede[nrms]?|(?:erste|zweite|dritte|vierte)[nrms]?|vom|seit)$/i
const OTHER_WEEK = /(?<!\p{L})(?:(?:über)?nächste|kommende)[nr]?\s+woche|(?<!\p{L})in\s+\S+\s+wochen?(?!\p{L})/iu
/** A date this recent is meant as past, not as next year. */
const RECENT_MS = 60 * 86_400_000
const MONTHS = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember']
const CALENDAR_DATE = new RegExp(
  `(?<!vom\\s+|seit\\s+|[\\d.,]|\\d\\.?\\s*[-–]\\s*)(\\d{1,2})\\.(?:(\\d{1,2})\\.(\\d{4}|\\d{2})?(?!\\d)|\\s*(${MONTHS.join('|')})(?!\\p{L})(?:\\s+(20\\d{2})(?!\\d))?)`, 'giu')

function only<T>(values: T[]): T | undefined {
  return new Set(values).size === 1 ? values[0] : undefined
}

function calendarDates(text: string, today: string): string[] {
  return [...text.matchAll(CALENDAR_DATE)].flatMap(([, day, month, numericYear, monthName, namedYear]) => {
    const monthNumber = month ? Number(month) : MONTHS.indexOf(monthName.toLowerCase()) + 1
    const rawYear = numericYear ?? namedYear
    const key = (year: number) => `${year}-${String(monthNumber).padStart(2, '0')}-${day.padStart(2, '0')}`
    const thisYear = Number(today.slice(0, 4))
    let date = key(rawYear ? Number(rawYear.length === 2 ? `20${rawYear}` : rawYear) : thisYear)
    if (!rawYear && Date.parse(today) - Date.parse(date) > RECENT_MS) date = key(thisYear + 1)
    const time = Date.parse(date)
    const real = Number.isFinite(time) && new Date(time).toISOString().startsWith(date)
    return real && date >= today ? [date] : []
  })
}

export function parseDueDate(text: string, now = new Date(), timeZone = 'Europe/Berlin'): string | undefined {
  if (/\bheute\b/i.test(text)) return dateKey(now, timeZone)
  // In "Freitag morgen" the word names the morning of that day, otherwise it is the day itself.
  const withoutMornings = text.replace(/(tag|mittwoch|sonnabend)\s+morgen\b/gi, '$1')
  for (const item of DUE_WORDS) {
    if (item.re.test(withoutMornings)) return shiftDateKey(now, item.days, timeZone)
  }
  const today = dateKey(now, timeZone)
  const dates = calendarDates(text, today)
  if (dates.length) return only(dates)
  const weekdays = [...text.matchAll(WEEKDAY)].filter(([, before]) => !before || !UNCLEAR_BEFORE_DAY.test(before))
  if (!weekdays.length || OTHER_WEEK.test(text)) return undefined
  const current = new Date(today).getUTCDay()
  return only(weekdays.map(([, , name]) => {
    const day = name.toLowerCase() === 'sonnabend' ? 6 : WEEKDAYS.indexOf(name.toLowerCase())
    return shiftDateKey(now, (day - current + 7) % 7 || 7, timeZone)
  }))
}

const CLOCK_TIME = /(?:^|[^\d.:,])(\d{1,2})(?:[:.](\d{2})\s*Uhr\b|:(\d{2})(?!\d)(?!\s*(?:std|stunden?|h|min|minuten)\b)|\s*Uhr\b(?:\s*(\d{2})\b)?)/gi
const TIME_RANGE = /\d\s*(?:Uhr\s*)?(?:-|–|bis)\s*\d/i

/** Clock time as HH:MM, only when the text names exactly one. */
export function parseClockTime(text: string): string | undefined {
  if (TIME_RANGE.test(text)) return undefined
  const matches = [...text.matchAll(CLOCK_TIME)]
  if (matches.length !== 1) return undefined
  const [, hour, dotted, colon, trailing] = matches[0]
  const minute = dotted ?? colon ?? trailing ?? '00'
  if (Number(hour) > 23 || Number(minute) > 59) return undefined
  return `${hour.padStart(2, '0')}:${minute}`
}

/** Value for the task field `time`: "YYYY-MM-DD", "YYYY-MM-DD HH:MM" or empty. */
export function taskPlanTime(text: string, due?: string): string {
  if (!due) return ''
  const clock = parseClockTime(text)
  return clock ? `${due} ${clock}` : due
}

export function inferPriority(text: string): DecisionEntities['priority'] {
  if (HIGH_PRIORITY.test(text)) return 'p2'
  return 'p3'
}

export function matchProject(text: string, projects: ProjectRef[] = []): ProjectRef | undefined {
  if (projects.length === 0) return undefined
  const hay = text.toLowerCase()
  const hits = projects.filter(project => {
    const aliases = [project.label, ...(project.aliases ?? [])]
    return aliases.some(alias => {
      const needle = alias.trim().toLowerCase()
      return needle.length >= 3 && hay.includes(needle)
    })
  })
  return hits.length === 1 ? hits[0] : undefined
}

export function taskTitle(text: string): string {
  return text
    .replace(/^\s*(task|todo|aufgabe)[:\s-]+/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140)
}

export function taskEntities(text: string, context: DecisionContext): DecisionEntities {
  const now = context.now ?? new Date()
  const timeZone = context.timeZone ?? 'Europe/Berlin'
  const project = matchProject(text, context.projects ?? [])
  return {
    title: taskTitle(text),
    due: parseDueDate(text, now, timeZone),
    priority: inferPriority(text),
    projectId: project?.id,
    projectLabel: project?.label,
    relatedProject: project?.id,
  }
}
