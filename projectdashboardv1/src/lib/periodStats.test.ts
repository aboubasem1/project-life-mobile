import { describe, expect, it } from 'vitest'
import { periodStats } from './periodStats'

const scores = new Map([
  ['2025-12-31', 10],
  ['2026-01-01', 30],
  ['2026-12-20', 40],
  ['2026-12-27', 50],
  ['2026-12-31', 90],
  ['2027-01-02', 70],
])

describe('periodStats', () => {
  it('compares the last seven days with the seven before', () => {
    const week = periodStats(scores, '2027-01-02', 'week')
    expect(week).toMatchObject({ start: '2026-12-27', days: 7, average: 70, previousAverage: 40, best: { date: '2026-12-31', score: 90 } })
    expect(week.bars.map(bar => bar.label)).toEqual(['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'])
    expect(week.bars.map(bar => bar.value)).toEqual([50, null, null, null, 90, null, 70])
  })

  it('covers thirty days in a month and labels one day per week', () => {
    const month = periodStats(scores, '2027-01-02', 'month')
    expect(month.bars).toHaveLength(30)
    expect(month.start).toBe('2026-12-04')
    expect(month.bars.filter(bar => bar.label).map(bar => bar.label)).toEqual(['5', '12', '19', '26', '2'])
  })

  it('averages whole months in a year', () => {
    const year = periodStats(scores, '2027-01-02', 'year')
    expect(year.bars).toHaveLength(12)
    expect(year.bars[0]).toMatchObject({ key: '2026-02', value: null })
    expect(year.bars[10]).toMatchObject({ key: '2026-12', value: 60 })
    expect(year.bars[11]).toMatchObject({ key: '2027-01', label: 'Jan', value: 70 })
    expect(year.previousAverage).toBe(20)
  })

  it('stays empty without entries', () => {
    expect(periodStats(new Map(), '2027-01-02', 'week')).toMatchObject({ average: null, previousAverage: null, best: null })
  })
})
