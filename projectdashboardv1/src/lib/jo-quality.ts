import { detectSkill } from './jo-skills'

export const ratings = ['Passt', 'Beleg fehlt', 'Faktenfehler', 'Auftrag verfehlt'] as const
type Rating = typeof ratings[number]
type Turn = { id: string; question: string; model: string | null; costEur: number; status: string; route: string }
export type Feedback = Partial<Record<string, Rating>>
const key = 'yo.review.v1'

// No prompts or answers in device feedback. Never use a rating to authorize a call.
export function readFeedback(): Feedback {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '[]')
    if (!Array.isArray(data)) return {}
    return Object.fromEntries(data.slice(-300).filter(pair => Array.isArray(pair) &&
      typeof pair[0] === 'string' && /^[a-f0-9-]{36}$/i.test(pair[0]) && ratings.includes(pair[1])))
  } catch { return {} }
}

export function saveFeedback(data: Feedback) {
  try {
    if (!Object.keys(data).length) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(Object.entries(data).slice(-300)))
    return true
  } catch { return false }
}

export function evaluate(turns: Turn[], feedback: Feedback) {
  const models = new Map<string,{name:string; accepted:number; reviewed:number; cost:number}>()
  const issues = new Map<string,number>()
  for (const t of turns) {
    const rating = feedback[t.id]
    const skill = detectSkill(t.question)
    if (!skill || !rating || t.status !== 'done' || t.route === 'sources') continue
    const name = t.model || t.route
    const row = models.get(name) ?? {name, accepted:0, reviewed:0, cost:0}
    row.reviewed++
    row.cost += t.costEur
    if (rating === 'Passt') row.accepted++
    else {
      const problem = skill.name + ' · ' + rating
      issues.set(problem, (issues.get(problem) ?? 0) + 1)
    }
    models.set(name,row)
  }
  return {
    models: Array.from(models.values()),
    suggestions: Array.from(issues).filter(([,n]) => n >= 3).map(([problem,n]) =>
      'Skillvorschlag: ' + problem + ' wurde ' + n + '-mal markiert. Entwirf eine Prüfregel. Keine Ursachen erfinden.')
  }
}
