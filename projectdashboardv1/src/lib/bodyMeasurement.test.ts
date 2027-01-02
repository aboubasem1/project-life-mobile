import { describe, expect, it } from 'vitest'
import { createDefaultEntry } from '../types/DashboardEntry'
import {
  buildDailyWeightPoints,
  normalizeBodyMeasurements,
  parseHealthIngestBody,
  parseMeasuredAt,
  selectTodayWeight,
  upsertManualDayWeight,
} from './bodyMeasurement'

const SHORTCUT_WEIGHT = {
  metric: 'weight',
  value: 56.8,
  unit: 'kg',
  date: '2026-09-13T07:42:00+02:00',
  source: 'Fitdays',
}

const HAE_FITDAYS = {
  data: {
    metrics: [
      {
        name: 'weight_body_mass',
        units: 'kg',
        data: [
          {
            qty: 79.4,
            date: '2026-09-20 08:10:00 +0200',
            source: 'Fitdays',
          },
        ],
      },
      {
        name: 'body_fat_percentage',
        units: '%',
        data: [
          {
            qty: 18.2,
            date: '2026-09-20 08:10:00 +0200',
            source: { name: 'Fitdays', bundleIdentifier: 'com.fitdays.scale' },
          },
        ],
      },
      {
        name: 'step_count',
        units: 'count',
        data: [
          {
            qty: 6400,
            date: '2026-09-20 08:10:00 +0200',
            source: 'Apple Health',
          },
        ],
      },
    ],
  },
}

const BITFIT_SCALE = {
  data: {
    metrics: [
      {
        name: 'body_mass',
        units: 'kg',
        data: [
          {
            Qty: 81.2,
            date: '2026-09-21 07:05:00 +0200',
            source: 'Bitfit',
          },
        ],
      },
    ],
  },
}

describe('health ingest payloads', () => {
  it('accepts the documented shortcut weight payload', () => {
    const parsed = parseHealthIngestBody(SHORTCUT_WEIGHT)
    expect(parsed.measurements).toHaveLength(1)
    expect(parsed.measurements[0]?.weightKg).toBe(56.8)
    expect(parsed.measurements[0]?.sourceApp).toBe('fitdays')
    expect(parsed.dailyPatches).toEqual([
      expect.objectContaining({
        date: '2026-09-13',
        weightKg: 56.8,
      }),
    ])
  })

  it('accepts Health Auto Export metrics from Fitdays, including steps', () => {
    const parsed = parseHealthIngestBody(HAE_FITDAYS)
    expect(parsed.measurements[0]?.weightKg).toBe(79.4)
    expect(parsed.measurements[0]?.bodyFatPercent).toBe(18.2)
    expect(parsed.measurements[0]?.sourceApp).toBe('fitdays')
    expect(parsed.dailyPatches).toEqual([
      expect.objectContaining({
        date: '2026-09-20',
        weightKg: 79.4,
        bodyFatPercent: 18.2,
        steps: 6400,
      }),
    ])
  })

  const stepRow = (time: string, qty: number, source = 'iPhone') => ({ qty, date: `2026-12-01 ${time} +0100`, source })
  const exportOf = (steps: unknown[], weight: unknown[] = []) => ({
    data: {
      metrics: [
        { name: 'step_count', units: 'count', data: steps },
        { name: 'weight_body_mass', units: 'kg', data: weight },
      ],
    },
  })

  it('keeps stored UTC stamps unchanged in every time zone', () => {
    const zone = process.env.TZ
    try {
      for (const tz of ['UTC', 'Europe/Berlin']) {
        process.env.TZ = tz
        expect(parseMeasuredAt('2026-12-01T07:12:00Z')).toBe('2026-12-01T07:12:00.000Z')
        expect(parseMeasuredAt('2026-12-01T08:12:00.000+01:00')).toBe('2026-12-01T07:12:00.000Z')
        const stored = [{ externalId: 'a', measuredAt: '2026-12-01T07:12:00.000Z', weightKg: 60 }]
        const reread = normalizeBodyMeasurements(normalizeBodyMeasurements(stored))
        expect(reread[0]?.measuredAt).toBe('2026-12-01T07:12:00.000Z')
      }
    } finally {
      if (zone === undefined) delete process.env.TZ
      else process.env.TZ = zone
    }
  })

  it('adds up hourly steps of a day', () => {
    const rows = Array.from({ length: 8 }, (_, i) => stepRow(`${String(9 + i).padStart(2, '0')}:00:00`, 500))
    const parsed = parseHealthIngestBody(exportOf(rows))
    expect(parsed.dailyPatches).toEqual([{ date: '2026-12-01', steps: 4000 }])
    expect(parsed.sampleIds).toEqual(['steps:2026-12-01:4000'])
  })

  it('does not count iPhone and Watch twice, or a repeated row', () => {
    const parsed = parseHealthIngestBody(exportOf([
      stepRow('09:00:00', 300),
      stepRow('09:00:00', 300),
      stepRow('09:20:00', 200),
      stepRow('09:10:00', 550, 'Apple Watch'),
      stepRow('10:00:00', 100),
    ]))
    expect(parsed.dailyPatches[0]?.steps).toBe(650)
  })

  it('keeps fractions until the day is added up', () => {
    const rows = Array.from({ length: 10 }, (_, i) => stepRow(`09:0${i}:00`, 0.4))
    expect(parseHealthIngestBody(exportOf(rows)).dailyPatches[0]?.steps).toBe(4)
  })

  it('keeps the weight behind a long step export', () => {
    const rows = Array.from({ length: 1440 }, (_, i) =>
      stepRow(`${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}:00`, 10))
    const parsed = parseHealthIngestBody(exportOf(rows, [{ qty: 60, date: '2026-12-01 08:12:00 +0100', source: 'Fitdays' }]))
    expect(parsed.measurements[0]?.weightKg).toBe(60)
    expect(parsed.dailyPatches).toEqual([expect.objectContaining({ date: '2026-12-01', weightKg: 60, steps: 14400 })])
  })

  it('keeps the newest body values when an export is over the limit', () => {
    const start = Date.parse('2020-01-01T08:00:00Z')
    const rows = Array.from({ length: 3000 }, (_, i) =>
      ({ qty: 60, date: new Date(start + i * 86_400_000).toISOString(), source: 'Fitdays' }))
    const parsed = parseHealthIngestBody(exportOf([], rows))
    expect(parsed.measurements).toHaveLength(2800)
    expect(parsed.measurements.some(item => item.measuredAt === rows[2999]?.date)).toBe(true)
  })

  it('accepts a Bitfit scale sample and lets it win over a same-day manual weight', () => {
    const parsed = parseHealthIngestBody(BITFIT_SCALE)
    const measurement = parsed.measurements[0]
    expect(measurement?.weightKg).toBe(81.2)
    expect(measurement?.sourceApp).toBe('bitfit')

    const manual = createDefaultEntry('2026-09-21')
    manual.weightKg = 80
    manual.weightMeasuredAt = '2026-09-21T07:00:00.000Z'
    const selected = selectTodayWeight({
      date: '2026-09-21',
      entry: manual,
      measurements: parsed.measurements,
    })
    expect(selected).toEqual(expect.objectContaining({
      value: 81.2,
      source: 'fitdays',
    }))

    const points = buildDailyWeightPoints([manual], parsed.measurements)
    expect(points.find(point => point.date === '2026-09-21')).toEqual(expect.objectContaining({
      kg: 81.2,
      sourceApp: 'bitfit',
    }))
  })

  it('replaces the same manual day weight instead of adding another row', () => {
    const first = upsertManualDayWeight([], '2026-11-01', 80.2, '2026-11-01T07:00:00.000Z')
    const second = upsertManualDayWeight(first, '2026-11-01', 80.4, '2026-11-01T07:05:00.000Z')
    expect(second.filter(item => item.externalId === 'manual-weight:2026-11-01')).toHaveLength(1)
    expect(second.find(item => item.externalId === 'manual-weight:2026-11-01')?.weightKg).toBe(80.4)
  })
})
