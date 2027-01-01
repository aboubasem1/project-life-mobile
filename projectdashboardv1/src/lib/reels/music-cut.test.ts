import { describe, expect, it } from 'vitest'
import { estimateGrid, timeline, presets, concepts, recipe } from './music-cut'

describe('music cut', () => {
  it('finds a regular pulse and its phase', () => {
    for (const bpm of [90, 120, 145]) {
      const samples = new Float32Array(16000 * 15)
      for (let t = 0.1; t < 15; t += 60 / bpm)
        samples.fill(0.7, Math.round(t * 16000), Math.round(t * 16000) + 160)
      const result = estimateGrid(samples, 16000)
      expect(result?.bpm).toBe(bpm)
      expect(Math.abs(result!.offset - 100)).toBeLessThan(12)
    }
  })
  it('does not pretend silence has a tempo', () => {
    expect(estimateGrid(new Float32Array(16000 * 10), 16000)).toBeNull()
  })
  it('keeps cuts aligned without accumulating rounded intervals', () => {
    const shots = timeline(180, 137, 100, 4, 3)
    expect(shots[0].ms).toBe(0)
    expect(shots[80].ms).toBe(Math.round(100 + (80 * 240000) / 137))
    expect(shots[80].take).toBe(2)
    expect(shots.at(-1)!.ms).toBeLessThan(179750)
  })
  it('rejects invalid grid inputs', () => {
    expect(timeline(30, 0, 0, 4, 2)).toEqual([])
    expect(timeline(30, 120, 0, 0, 2)).toEqual([])
    expect(timeline(Infinity, 120, 0, 4, 2)).toEqual([])
  })
  it('distinguishes alternatives and AI briefs from observed effects', () => {
    expect(new Set(presets).size).toBe(31)
    expect(new Set(concepts).size).toBe(15)
    const s = timeline(6, 120, 0, 4, 2)[1]
    expect(recipe(s, 0.2).aiBrief).toBeNull()
    const cut = recipe({ ...s, fx: 25, idea: 1 }, 0.2)
    expect(cut.alternativeRecipe?.transition).toBe('fade')
    expect(cut.alternativeRecipe?.evidenceTimecodesMs).toEqual([])
    expect(cut.aiBrief).toContain(concepts[1])
  })
})
