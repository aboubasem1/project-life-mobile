import { describe, expect, it } from 'vitest'
import { assessCapacity, estimateTaskMinutes, parsePlanningTime, type PlanningTask } from './timeCapacity'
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
