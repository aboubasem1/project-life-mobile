import { describe, expect, it } from 'vitest'
import { isLastNight } from './lastNight'

describe('isLastNight', () => {
  const now = new Date('2027-01-02T09:00:00+01:00')
  it.each([
    ['2027-01-01T17:59:59+01:00', false],
    ['2027-01-01T18:00:00+01:00', true],
    ['2027-01-02T00:00:00+01:00', true],
    ['2027-01-02T07:59:59+01:00', true],
    ['2027-01-02T08:00:00+01:00', false],
    ['not a date', false],
  ])('%s is %s', (at, expected) => expect(isLastNight(at, now)).toBe(expected))

  it('keeps the limits in the night the clocks change', () => {
    const sunday = new Date('2027-03-28T10:00:00+02:00')
    expect(isLastNight('2027-03-27T18:00:00+01:00', sunday)).toBe(true)
    expect(isLastNight('2027-03-28T07:30:00+02:00', sunday)).toBe(true)
    expect(isLastNight('2027-03-28T08:00:00+02:00', sunday)).toBe(false)
  })
})
