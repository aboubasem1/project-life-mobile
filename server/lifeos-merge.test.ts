import { describe, expect, it } from 'vitest'
import { mergeLifeOsSnapshots } from './lifeos-merge.js'

const at = (n: number) => new Date(Date.UTC(2026, 0, 1) + n * 60_000).toISOString()
const list = (prefix: string, from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => ({ id: `${prefix}${from + i}`, createdAt: at(from + i) }))

describe('mergeLifeOsSnapshots attachments', () => {
  const stored = { id: 'c', updatedAt: at(1), fileName: 'a.png', fileObjectId: 'o', fileStorageKey: 'k', fileSize: 3 }
  const device = { id: 'c', updatedAt: at(1), fileName: 'a.png', fileDataUrl: 'data:image/png;base64,AAAA' }
  const merge = (incoming: object, current: object = stored) =>
    (mergeLifeOsSnapshots({ captures: [current] }, { captures: [incoming] }) as { captures: Array<Record<string, unknown>> }).captures[0]

  it('keeps the stored file when a device still sends the embedded one', () => {
    expect(merge(device)).toMatchObject({ fileStorageKey: 'k', fileObjectId: 'o', fileDataUrl: undefined })
    expect(merge({ ...device, title: 'Neu', updatedAt: at(2) })).toMatchObject({ title: 'Neu', fileStorageKey: 'k', fileDataUrl: undefined })
  })

  it('never drops an embedded file that is not stored', () => {
    expect(merge(device, { id: 'c', updatedAt: at(0) })).toEqual(device)
    expect(merge({ ...device, fileName: 'b.png' })).toMatchObject({ fileName: 'b.png', fileDataUrl: device.fileDataUrl })
  })
})

describe('mergeLifeOsSnapshots history limits', () => {
  it('keeps only the newest technical history, like the app does', () => {
    const merged = mergeLifeOsSnapshots(
      { events: list('e', 0, 2000), webhookLogs: list('w', 0, 200), insights: list('i', 0, 80) },
      { events: list('e', 1500, 2600), webhookLogs: list('w', 150, 260), insights: list('i', 60, 100) },
    ) as Record<string, Array<{ id: string }>>
    expect(merged.events).toHaveLength(2000)
    expect(merged.events[0].id).toBe('e600')
    expect(merged.events.at(-1)?.id).toBe('e2599')
    expect(merged.webhookLogs).toHaveLength(200)
    expect(merged.insights).toHaveLength(80)
  })

  it('keeps the newest entries when an older device syncs last', () => {
    const merged = mergeLifeOsSnapshots(
      { events: list('e', 1000, 3000) }, { events: list('e', 0, 2000) },
    ) as { events: Array<{ id: string }> }
    expect(merged.events.at(-1)?.id).toBe('e2999')
    expect(merged.events).toHaveLength(2000)
  })

  it('never shortens what the owner wrote or measured', () => {
    const merged = mergeLifeOsSnapshots(
      { captures: list('c', 0, 3000), signals: list('s', 0, 4000) },
      { captures: list('c', 3000, 5000), signals: list('s', 4000, 4500) },
    ) as Record<string, unknown[]>
    expect(merged.captures).toHaveLength(5000)
    expect(merged.signals).toHaveLength(4500)
  })
})
