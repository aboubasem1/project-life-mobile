import { describe, expect, it } from 'vitest'
import { areaFromHash } from './areas'

describe('areaFromHash', () => {
  it('marks the most specific area of the open page', () => {
    expect(areaFromHash('#/inbox')).toBe('/inbox')
    expect(areaFromHash('#/knowledge?id=abc')).toBe(2)
    expect(areaFromHash('#/knowledge?tab=transcript')).toBe('/knowledge?tab=transcript')
    expect(areaFromHash('#/studios/agenten')).toBe(1)
    expect(areaFromHash('#/studios/kreativ')).toBe('/studios/kreativ')
    expect(areaFromHash('#/lab')).toBe('/lab')
    expect(areaFromHash('#/lab/daten/todos')).toBe('/lab/daten/todos')
  })

  it('marks nothing on a page without its own entry', () => {
    expect(areaFromHash('#/project?id=1')).toBeUndefined()
  })
})
