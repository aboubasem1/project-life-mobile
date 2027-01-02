import { describe, expect, it, vi } from 'vitest'
import { reloadForNewVersion } from './lazyView'

function host(now: number, values = new Map<string, string>()) {
  return {
    values,
    now: () => now,
    reload: vi.fn(),
    storage: { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } },
  }
}

describe('reloadForNewVersion', () => {
  it('reloads once and not again right after', () => {
    const first = host(1_000_000)
    expect(reloadForNewVersion(first)).toBe(true)
    expect(first.reload).toHaveBeenCalledOnce()
    const second = host(1_010_000, first.values)
    expect(reloadForNewVersion(second)).toBe(false)
    expect(second.reload).not.toHaveBeenCalled()
  })

  it('reloads again for a later deployment', () => {
    const first = host(1_000_000)
    reloadForNewVersion(first)
    expect(reloadForNewVersion(host(1_100_000, first.values))).toBe(true)
  })

  it('does not reload when the attempt cannot be remembered', () => {
    const blocked = { ...host(1_000_000), storage: { getItem: () => null, setItem: () => { throw new Error('quota') } } }
    expect(reloadForNewVersion(blocked)).toBe(false)
    expect(blocked.reload).not.toHaveBeenCalled()
  })
})
