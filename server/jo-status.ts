import { resolveNextAction } from '../projectdashboardv1/src/lib/lifeos/domain.js'
import type { ProjectLike } from '../projectdashboardv1/src/lib/lifeos/types.js'

/** Name stored as the model of these answers. No model is involved: everything is counted from the owner's projects. */
export const STATUS_SOURCE = 'LifeOS-Projekte'
const MAX_PROJECTS = 8
const ALL = /^(alle|alles|portfolio|gesamt)?$/i
const FILLER = /\b(bitte|schlank|yo|für|von|zu|projekt|projekte|mein|meine)\b/giu

const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown, length = 120) => typeof value === 'string' ? value.replace(/[*`\s]+/g, ' ').trim().slice(0, length) : ''
const day = (value: unknown) => /^\d{4}-\d{2}-\d{2}/.exec(typeof value === 'string' ? value : '')?.[0]
const plain = (value: string) => value.toLocaleLowerCase('de').replace(/[^\p{L}\p{N}]+/gu, '')
const german = (iso: string) => iso.split('-').reverse().join('.')

/** The project named with „Status quo“, '' for all of them, or null when this is an ordinary question. */
export function statusCommand(question: string): string | null {
  const match = /^(.{0,60}?)\bstatus[\s-]*quo\b(.{0,60})$/iu.exec(question.trim())
  if (!match || question.includes('?') || /^(was|wie|warum|wieso|ist|sind|erkl)/iu.test(question.trim())) return null
  const rest = `${match[1]} ${match[2]}`.replace(/[„“"':,.!]/gu, ' ').replace(FILLER, ' ').replace(/\s+/g, ' ').trim()
  if (rest.split(' ').length > 5) return null
  return ALL.test(rest) ? '' : rest
}

/** Synced data comes from devices, so every field is checked. */
export function projectsOf(dashboardPlus: unknown): ProjectLike[] {
  if (!record(dashboardPlus) || !Array.isArray(dashboardPlus.boards)) return []
  return dashboardPlus.boards.filter(record).filter(board => text(board.label)).map((board): ProjectLike => ({
    id: String(board.id ?? ''), label: text(board.label, 60),
    status: board.status === 'paused' || board.status === 'done' || board.status === 'archived' ? board.status : 'active',
    priority: board.priority === 'p1' || board.priority === 'p2' || board.priority === 'p3' ? board.priority : 'p4',
    targetDate: day(board.targetDate), nextAction: text(board.nextAction) || undefined,
    milestones: (Array.isArray(board.milestones) ? board.milestones : []).filter(record).filter(item => text(item.title))
      .map(item => ({ id: String(item.id ?? ''), title: text(item.title), done: item.done === true, due: day(item.due) })),
    tasks: (Array.isArray(board.tasks) ? board.tasks : []).filter(record).filter(item => text(item.title)).map(item => ({
      id: String(item.id ?? ''), title: text(item.title), done: item.done === true,
      plannedMinutes: typeof item.plannedMinutes === 'number' && item.plannedMinutes > 0 ? Math.round(item.plannedMinutes) : undefined,
    })),
  }))
}

function measure(project: ProjectLike, today: string) {
  const milestones = project.milestones ?? []
  const steps = milestones.length ? milestones : project.tasks
  const done = steps.filter(step => step.done).length
  const percent = steps.length ? Math.round(done / steps.length * 100) : null
  const finished = project.status === 'done' || percent === 100
  const late = finished ? undefined
    : [project.targetDate, ...milestones.filter(item => !item.done).map(item => item.due)].filter((due): due is string => Boolean(due && due < today)).sort()[0]
  return {
    done, total: steps.length, unit: milestones.length ? 'Meilensteinen' : 'Aufgaben', percent, late,
    light: finished ? '🟢' : late ? '🔴' : percent === null ? '⚪' : '🟡',
  }
}

type AgentWork = { agent: string; project: string; task: string; kind: string; text: string; createdAt: string }

/** What the agents do right now and what they finished in the last day, from their shared work log. */
export function agentsAnswer(open: AgentWork[], recent: AgentWork[], name: string, now: Date): string {
  const wanted = plain(name)
  const mine = (note: AgentWork) => !wanted || plain(note.project).includes(wanted)
  const since = new Date(now.getTime() - 86_400_000).toISOString()
  const rows = [...open.filter(mine), ...recent.filter(note => mine(note) && note.kind === 'done' && note.createdAt > since)].slice(0, 5)
  const light = (kind: string) => kind === 'done' ? '🟢' : kind === 'blocked' ? '🔴' : '🟡'
  return rows.length ? `**Agenten**\n${rows.map(note => `${light(note.kind)} ${text(note.project, 60)}: ${text(note.task, 80)} · ${text(note.agent, 60)}`).join('\n')}` : ''
}

type Before = { answer: string; createdAt: string } | null

/** Two or three lines. The first one is also what the next status reads to tell the change. */
function headline(project: ProjectLike, today: string, before: Before): string {
  const now = measure(project, today)
  if (now.percent === null) return `${now.light} **${project.label}**\nKeine Schritte hinterlegt`
  const filled = Math.round(now.percent / 10)
  const line = before?.answer.split('\n').find(row => row.includes(`**${project.label}** · `))
  const old = /\*\* · (\d{1,3}) %/.exec(line ?? '')?.[1]
  const change = old === undefined ? 0 : now.percent - Number(old)
  return [
    `${now.light} **${project.label}** · ${now.percent} %`,
    `${'█'.repeat(filled)}${'░'.repeat(10 - filled)} ${now.done} von ${now.total} ${now.unit}`,
    [change && before ? `${change > 0 ? '+' : ''}${change} seit ${before.createdAt.slice(8, 10)}.${before.createdAt.slice(5, 7)}.` : '',
      now.late ? `überfällig seit ${german(now.late)}` : ''].filter(Boolean).join(' · '),
  ].filter(Boolean).join('\n')
}

function nextSteps(project: ProjectLike): string[] {
  const first = resolveNextAction(project)?.text
  const open = project.tasks.filter(task => !task.done)
  const named = open.map(task => task.plannedMinutes ? `${task.title} (${task.plannedMinutes} Min.)` : task.title)
  const manual = first && !open.some(task => task.title === first) ? [first] : []
  return [...manual, ...named].slice(0, 3)
}

const numbered = (rows: string[]) => rows.map((row, index) => `${index + 1}. ${row}`).join('\n')

export function statusAnswer(projects: ProjectLike[], name: string, today: string, before: Before, view: 'status' | 'next' | 'gaps' = 'status'): { answer: string; notice?: string } {
  const open = projects.filter(project => project.status !== 'archived')
  if (!open.length) return { answer: 'In LifeOS sind noch keine Projekte angelegt. Sag „Pack LifeOS“ in einem Chat mit Claude oder lege unter Planung eines an.' }
  const title = (label: string) => `**${label} · ${german(today)}**`

  if (name) {
    const wanted = plain(name)
    const found = open.filter(project => plain(project.label) === wanted)
    const matches = found.length ? found : open.filter(project => wanted.length > 2 && (plain(project.label).includes(wanted) || wanted.includes(plain(project.label))))
    if (!matches.length) return { answer: `„${text(name, 60)}“ finde ich nicht in deinen Projekten. Vorhanden sind:\n\n${open.slice(0, 20).map(project => `- ${project.label}`).join('\n')}` }
    if (matches.length === 1 && view === 'status') {
      const project = matches[0]
      const steps = nextSteps(project)
      const milestones = (project.milestones ?? []).slice(0, 12).map(item => `${item.done ? '🟢' : item.due && item.due < today ? '🔴' : '🟡'} ${item.title}${!item.done && item.due ? ` · bis ${german(item.due)}` : ''}`)
      return {
        answer: [title('Status quo'), headline(project, today, before), milestones.length && `**Meilensteine**\n${milestones.join('\n')}`,
          steps.length ? `**Nächste Schritte**\n\n${numbered(steps)}` : measure(project, today).percent === 100 ? '' : 'Kein nächster Schritt hinterlegt.'].filter(Boolean).join('\n\n'),
        notice: 'Aus deinen Projektdaten gezählt. Potenzial und Wartezeiten sind dort nicht hinterlegt.',
      }
    }
    open.splice(0, open.length, ...matches)
  }

  const rank = (project: ProjectLike) => {
    const now = measure(project, today)
    return `${now.late ? 0 : now.percent === null ? 2 : 1}${project.priority}${String(100 - (now.percent ?? 0)).padStart(3, '0')}`
  }
  const active = open.filter(project => project.status === 'active' && measure(project, today).percent !== 100).sort((a, b) => rank(a).localeCompare(rank(b)))
  if (view === 'gaps') {
    const rows = active.flatMap(project => {
      const gaps = [!nextSteps(project).length && 'nächster Schritt', !project.targetDate && 'Zieldatum'].filter(Boolean)
      return gaps.length ? [project.label + ' · ' + gaps.join(', ')] : []
    })
    return { answer: [title('Was fehlt'), numbered(rows.slice(0, MAX_PROJECTS)) || 'Keine offenen Planungslücken gefunden.'].join('\n\n'),
      notice: 'Geprüft wurden nächste Schritte und Zieldaten aktiver Projekte.' }
  }
  if (view === 'next') {
    const perProject = active.map(project => nextSteps(project).map(step => project.label + ' · ' + step))
    const rows = [0, 1, 2].flatMap(index => perProject.flatMap(steps => steps.slice(index, index + 1)))
    return { answer: [title('Next Move'), numbered(rows.slice(0, 3)) || 'Keine nächsten Schritte in aktiven Projekten hinterlegt.'].join('\n\n') }
  }
  const shown = active.slice(0, MAX_PROJECTS)
  const steps = active.flatMap(project => nextSteps(project).slice(0, 1).map(step => `${project.label}: ${step}`)).slice(0, 3)
  const count = (label: string, test: (project: ProjectLike) => boolean) => { const n = open.filter(test).length; return n ? `${n} ${label}` : '' }
  const rest = [active.length > shown.length ? `${active.length - shown.length} weitere aktiv` : '',
    count('pausiert', project => project.status === 'paused'),
    count('fertig', project => project.status === 'done' || (project.status === 'active' && measure(project, today).percent === 100))].filter(Boolean)
  return {
    answer: [title('Status quo'), ...shown.map(project => headline(project, today, before)), rest.length && `Dazu: ${rest.join(', ')}`,
      steps.length && `**Nächste Schritte**\n\n${numbered(steps)}`].filter(Boolean).join('\n\n'),
    notice: 'Aus deinen Projektdaten gezählt. Mehr zu einem Projekt: „Status quo“ und sein Name.',
  }
}
