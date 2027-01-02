import { expect, it } from 'vitest'
import { addProposedProject, nextSteps, type NextStepTask } from './nextSteps'

const proposal = { id: 'p', agent: 'Claude', title: 'Health', content: 'Ziel', source: '', createdAt: '', steps: [{ title: 'Eins', note: 'So', minutes: 5 }, { title: 'Zwei' }] }
type Board = { id: string; label: string; count: number; status?: string; showNext?: boolean; tasks: NextStepTask[] }

it('creates one project and shows only its next step', () => {
  const boards = addProposedProject<NextStepTask, Board>([], proposal, true, 'now')
  expect(boards).toHaveLength(1)
  expect(nextSteps(boards)).toMatchObject([{ task: { title: 'Eins', note: 'So', plannedMinutes: 5 }, position: 1, total: 2 }])
  boards[0].tasks[0].done = true
  expect(nextSteps(boards)).toMatchObject([{ task: { title: 'Zwei' }, position: 2 }])
  boards[0].tasks[1].done = true
  expect(nextSteps(boards)).toEqual([])
})

it('adds nothing when it is confirmed twice, and keeps finished steps', () => {
  const once = addProposedProject<NextStepTask, Board>([], proposal, true, 'now')
  once[0].tasks[0].done = true
  const twice = addProposedProject(once, proposal, true, 'later')
  expect(twice).toHaveLength(1)
  expect(twice[0].tasks.map(task => task.done)).toEqual([true, false])
})

it('adds steps to a running project with the same name, not to a finished one', () => {
  const own: Board = { id: 'x', label: 'health ', count: 1, tasks: [{ id: 'a', title: 'Alt', done: false }] }
  expect(addProposedProject([own], proposal, false, 'now')[0].tasks.map(task => task.title)).toEqual(['Alt', 'Eins', 'Zwei'])
  expect(addProposedProject([{ ...own, status: 'done' }], proposal, false, 'now')).toHaveLength(2)
})

it('hides paused projects and projects without the setting', () => {
  const board: Board = { id: 'x', label: 'X', count: 1, tasks: [{ id: 'a', title: 'A', done: false }] }
  expect(nextSteps([board, { ...board, showNext: true, status: 'paused' }])).toEqual([])
})
