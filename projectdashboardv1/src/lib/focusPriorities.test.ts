import { describe, expect, it } from 'vitest'
import { selectFocusPriorities } from './focusPriorities'

describe('selectFocusPriorities', () => {
  it('keeps the first five anchors stable when a task is completed', () => {
    const anchors = ['A', 'B', 'C', 'D', 'E', 'F']
    const before = selectFocusPriorities(anchors, [])
    const after = selectFocusPriorities(anchors, [true])
    expect(after.map(item => item.index)).toEqual(before.map(item => item.index))
    expect(after[0]).toEqual({ index: 0, title: 'A', done: true })
    expect(after.filter(item => !item.done).map(item => item.title)).toEqual(['B', 'C', 'D', 'E'])
  })
  it('handles an empty day and fewer than five anchors without fake tasks', () => {
    expect(selectFocusPriorities([], [])).toEqual([])
    expect(selectFocusPriorities(['A', 'B'], [false, true])).toEqual([
      { index: 0, title: 'A', done: false },
      { index: 1, title: 'B', done: true },
    ])
  })
  it('retains the original index when a blank anchor is ignored', () => {
    expect(selectFocusPriorities(['', 'B'], [false, true])).toEqual([
      { index: 1, title: 'B', done: true },
    ])
  })
  it('retains all five finished items for undo rather than displaying backlog', () => {
    const tasks = selectFocusPriorities(['A', 'B', 'C', 'D', 'E', 'F'], [true, true, true, true, true])
    expect(tasks).toHaveLength(5)
    expect(tasks.every(item => item.done)).toBe(true)
  })
})
