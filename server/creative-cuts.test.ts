import { describe, expect, it } from 'vitest'
import { buildCutReport, parseSceneTimes } from './creative-cuts.js'
describe('creative cuts', () => {
  it('deduplicates and sorts valid millisecond timestamps', () => {
    expect(parseSceneTimes('pts_time:2.5\npts_time:1\npts_time:1\npts_time:0\npts_time:8', 5000)).toEqual([1000,2500])
  })
  it('constructs contiguous shot intervals', () => {
    const report = buildCutReport([1000,2500], 5000)
    expect(report.shots.map(s => s.durationMs)).toEqual([1000,1500,2500])
    expect(report.cutsPerMinute).toBe(24)
  })
  it('handles a single shot', () => {
    expect(buildCutReport([], 1000).shots).toEqual([{startMs:0,endMs:1000,durationMs:1000}])
  })
})
