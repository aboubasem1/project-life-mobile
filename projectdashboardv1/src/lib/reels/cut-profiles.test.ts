import { describe, expect, it } from 'vitest'
import { profiles, planCuts, type Report } from './cut-profiles'

const report: Report = { status:'done', schemaVersion:1, method:'test', threshold:.32, durationMs:24000,
  cutsMs:[5500,7000,10000], shots:[], cutsPerMinute:0, coverageLimited:false, note:'' }

describe('cut profiles', () => {
  it.each(profiles)('keeps $name ordered, bounded and non-overlapping', p => {
    for (const durationMs of [500, 1400, 3400, 12987, 180000]) {
      const clips = planCuts({...report,durationMs},p)
      let end = 0, total = 0
      for (const clip of clips) {
        expect(clip.start).toBeGreaterThanOrEqual(end)
        expect(clip.end).toBeGreaterThan(clip.start)
        expect(clip.end).toBeLessThanOrEqual(durationMs)
        end = clip.end
        total += end - clip.start
      }
      expect(total).toBeLessThanOrEqual(12000)
    }
  })
  it('uses scene starts, distinct pacing and continuous speech', () => {
    expect(new Set(profiles.map(p => JSON.stringify(planCuts(report,p)))).size).toBe(5)
    expect(planCuts(report,profiles[2])[1].start).toBe(10000)
    expect(planCuts(report,profiles[4])).toEqual([{start:0,end:12000}])
  })
  it('aligns output edits to beats when available', () => {
    expect(planCuts(report,profiles[3])[0].end).toBe(1500)
    expect(planCuts({...report,audio:{status:'done',beatsMs:[1430],bpm:126,confidence:.7,onsetsMs:[]}},profiles[3])[0].end).toBe(1430)
  })
})
