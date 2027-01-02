import type { Proposal } from './agents'

export type NextStepTask = { id: string; title: string; done: boolean; note?: string; plannedMinutes?: number }
export type NextStepBoard = { id: string; label: string; status?: string; showNext?: boolean; tasks: readonly NextStepTask[] }

/** More would turn Today into a backlog again. */
const MAX_ON_TODAY = 3

/** The first open task of each running project that should show up on Today. */
export function nextSteps(boards: readonly NextStepBoard[]) {
  return boards.flatMap(board => {
    if (!board.showNext || (board.status && board.status !== 'active')) return []
    const index = board.tasks.findIndex(task => !task.done)
    return index < 0 ? [] : [{ board, task: board.tasks[index], position: index + 1, total: board.tasks.length }]
  }).slice(0, MAX_ON_TODAY)
}

type NewTask = NextStepTask & { tag: string; time: string; priority: 'p3' }
type NewBoard = NextStepBoard & { count: number; outcome?: string; lastActivityAt?: string }

/** Adds confirmed steps. The ids come from the proposal, so confirming twice never adds a step twice. */
export function addProposedProject<Task extends NextStepTask, Board extends Omit<NewBoard, 'tasks'> & { tasks: Task[] }>(
  boards: Board[], proposal: Proposal, showNext: boolean, now: string,
): Board[] {
  const tasks = (proposal.steps ?? []).map((step, index): NewTask => ({
    id: `proposal-${proposal.id}-${index + 1}`, title: step.title, tag: '', time: '', done: false, priority: 'p3',
    ...(step.note ? { note: step.note } : {}), ...(step.minutes ? { plannedMinutes: step.minutes } : {}),
  })) as unknown as Task[]
  const name = proposal.title.trim().toLowerCase()
  const target = boards.find(board => board.id === `proposal-${proposal.id}`)
    ?? boards.find(board => board.label.trim().toLowerCase() === name && board.status !== 'archived' && board.status !== 'done')
  if (!target) {
    const board: NewBoard = {
      id: `proposal-${proposal.id}`, label: proposal.title, count: tasks.length, tasks, status: 'active',
      ...(proposal.content ? { outcome: proposal.content } : {}), showNext, lastActivityAt: now,
    }
    return [...boards, board as unknown as Board]
  }
  const known = new Set(target.tasks.map(task => task.id))
  return boards.map(board => board === target
    ? { ...board, showNext: showNext || board.showNext, lastActivityAt: now, tasks: [...board.tasks, ...tasks.filter(task => !known.has(task.id))] }
    : board)
}
