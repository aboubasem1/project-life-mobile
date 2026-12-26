import { describe, expect, it } from 'vitest'
import { assessCapacity, estimateTaskMinutes, parsePlanningTime, suggestCapacityMoves, type PlanningTask } from './timeCapacity'
const day = '2026-12-06'
const task = (id: string, patch: Partial<PlanningTask> = {}): PlanningTask => ({ id, title: id, source: 'focus', plannedMinutes: 60, ...patch })
const assess = (tasks: PlanningTask[], grossMinutes = 300) => assessCapacity({ date: day, today: day, grossMinutes, tasks })
describe('time capacity', () => {
  it('estimates explicit durations and uses sensible local defaults', () => {
    expect(estimateTaskMinutes('Sport 1,5 Stunden 15 min')).toBe(105)
    expect(estimateTaskMinutes('Server einrichten')).toBe(90)
    expect(estimateTaskMinutes('E-Mail beantworten')).toBe(15)
  })
  it('rejects invalid times and dates', () => {
    expect(parsePlanningTime('25:00', day)).toEqual({})
    expect(parsePlanningTime('2026-02-30', day)).toEqual({})
    expect(parsePlanningTime('2026-12-07 09:30', day)).toEqual({ date: '2026-12-07', start: 570 })
  })
  it('reserves 20 percent and separates backlog from actual day overload', () => {
    const result = assess([task('a', { time: day, plannedMinutes: 180 }), task('b', { plannedMinutes: 90 })])
    expect(result.capacityMinutes).toBe(240)
    expect(result.plannedOverMinutes).toBe(0)
    expect(result.queueOverMinutes).toBe(30)
    expect(result.status).toBe('warning')
  })
  it('counts completed scheduled work, excludes other dates and unscheduled board tasks, dedupes ids', () => {
    const result = assess([task('a', { time: day, done: true, actualMinutes: 80 }), task('b', { time: day, plannedMinutes: 180 }), task('b', { time: day }), task('c', { time: '2026-12-07' }), task('d', { source: 'board' })])
    expect(result.remainingMinutes).toBe(160)
    expect(result.plannedMinutes).toBe(180)
    expect(result.plannedOverMinutes).toBe(20)
  })
  it('detects actual overlaps but not touching intervals', () => {
    const result = assess([task('a', { time: '10:00' }), task('b', { time: '10:30' }), task('c', { time: '11:30' })])
    expect(result.conflicts).toEqual([{ first: 'a', second: 'b', minutes: 30 }])
  })
  it('flags midnight overflow and zero capacity', () => {
    expect(assess([task('a', { time: '23:30' })], 0).beyondMidnight).toEqual(['a'])
    expect(assess([task('a', { time: day })], 0).status).toBe('conflict')
  })
  it('counts dated anchors and ignores completed undated focus items', () => {
    const result = assess([task('a', { source: 'anchor' }), task('b', { done: true }), task('c', { source: 'board', time: day })])
    expect(result.plannedMinutes).toBe(120)
    expect(result.queueMinutes).toBe(0)
  })
})

describe('capacity move suggestions', () => {
  const next = '2026-12-07'
  const after = '2026-12-08'
  const suggestions = (tasks: PlanningTask[], grossMinutes = 300, date = day) => {
    const assessDay = (forDate: string) => assessCapacity({
      date: forDate, today: day, grossMinutes,
      tasks: forDate === date ? tasks : tasks.filter(item => item.source !== 'anchor'),
    })
    return suggestCapacityMoves({ date, today: day, tasks, assessment: assessDay(date), assessDay })
  }
  it('moves lower priority flexible work first, and reserves target capacity across suggestions', () => {
    const tasks = [
      task('important', { time: day, priority: 'p2', plannedMinutes: 120 }),
      task('later', { time: day, priority: 'p3', plannedMinutes: 100 }),
      task('low', { time: day, priority: 'p4', plannedMinutes: 90, source: 'board' }),
      task('existing', { time: next, plannedMinutes: 125 }),
    ]
    const result = suggestions(tasks)
    expect(result.moves).toEqual([{ id: 'low', source: 'board', title: 'low', from: day, date: next, minutes: 90 }])
    expect(result.stillOverMinutes).toBe(0)
    expect(tasks[2].time).toBe(day)
    const twoMoves = suggestions([...tasks, task('anchor', { source: 'anchor', plannedMinutes: 100 })])
    expect(twoMoves.moves.map(move => [move.id, move.date])).toEqual([['low', next], ['later', after]])
  })
  it('leaves P1, anchors, fixed times, completed work and undated backlog untouched', () => {
    const result = suggestions([
      task('top', { time: day, priority: 'p1' }), task('fixed', { time: '10:00', priority: 'p4' }),
      task('anchor', { source: 'anchor' }), task('done', { time: day, done: true }),
      task('queue', { priority: 'p4' }), task('movable', { time: day, plannedMinutes: 30, priority: 'p4' }),
    ], 150)
    expect(result.moves.map(move => move.id)).toEqual(['movable'])
    expect(result.stillOverMinutes).toBe(120)
  })
  it('uses the next available day rather than overfilling tomorrow', () => {
    const result = suggestions([
      task('big', { source: 'anchor', plannedMinutes: 240 }),
      task('move me', { time: day, plannedMinutes: 80 }),
      task('booked', { time: next, plannedMinutes: 180 }),
    ])
    expect(result.moves.map(move => move.date)).toEqual([after])
  })
  it('does not suggest moves for a queue-only warning, a past day or a task that cannot fit', () => {
    expect(suggestions([task('queue', { plannedMinutes: 300 })]).moves).toEqual([])
    expect(suggestions([task('past', { time: '2026-12-05', plannedMinutes: 300 })], 300, '2026-12-05').moves).toEqual([])
    const result = suggestions([task('too long', { time: day, plannedMinutes: 300 })])
    expect(result.moves).toEqual([])
    expect(result.stillOverMinutes).toBe(60)
  })
})
