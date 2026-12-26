import type { LifeOsState } from './types.js'

/** When an entry was deleted, by "kind:id". Other devices would otherwise bring it back with the next sync. */
export type Deletions = Record<string, string>
export type DeletableKind = 'knowledge' | 'captures' | 'decisions'

export const DELETABLE_KINDS: DeletableKind[] = ['knowledge', 'captures', 'decisions']
const MAX_DELETIONS = 5000

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function time(value: unknown): number {
  return typeof value === 'string' ? Date.parse(value) || 0 : 0
}

/** The latest deletion of each entry from any number of devices. */
export function mergeDeletions(...sources: unknown[]): Deletions {
  const latest = new Map<string, string>()
  for (const source of sources) {
    for (const [key, at] of Object.entries(record(source))) {
      if (!DELETABLE_KINDS.some(kind => key.startsWith(`${kind}:`)) || !time(at)) continue
      if (time(at) > time(latest.get(key))) latest.set(key, at as string)
    }
  }
  return Object.fromEntries([...latest]
    .sort((a, b) => time(b[1]) - time(a[1]) || a[0].localeCompare(b[0])).slice(0, MAX_DELETIONS)
    .sort((a, b) => a[0].localeCompare(b[0])))
}

export function isDeleted(deletions: Deletions, kind: DeletableKind, item: unknown): boolean {
  const row = record(item)
  const at = time(deletions[`${kind}:${String(row.id)}`])
  return at > 0 && time(row.updatedAt ?? row.createdAt) <= at
}

/** Drops deleted entries. One that was edited after the deletion stays. */
export function withoutDeleted<T>(kind: DeletableKind, items: T[], deletions: Deletions): T[] {
  return items.filter(item => !isDeleted(deletions, kind, item))
}

export function deleteLifeOsItem(state: LifeOsState, kind: DeletableKind, id: string, now = new Date().toISOString()): LifeOsState {
  const item = (state[kind] as Array<{ id: string; updatedAt: string }>).find(entry => entry.id === id)
  if (!item) return state
  const at = time(item.updatedAt) > time(now) ? item.updatedAt : now
  return {
    ...state,
    [kind]: (state[kind] as Array<{ id: string }>).filter(entry => entry.id !== id),
    deleted: mergeDeletions(state.deleted, { [`${kind}:${id}`]: at }),
  }
}

/** The owner explicitly brings an entry back, so it has to be newer than its deletion. */
export function revive<T extends { id: string; updatedAt: string }>(kind: DeletableKind, item: T, deletions: Deletions, now = Date.now()): T {
  if (!isDeleted(deletions, kind, item)) return item
  return { ...item, updatedAt: new Date(Math.max(now, time(deletions[`${kind}:${item.id}`]) + 1)).toISOString() }
}

export function reviveBackup(backup: LifeOsState, deletions: Deletions): LifeOsState {
  return {
    ...backup,
    knowledge: backup.knowledge.map(item => revive('knowledge', item, deletions)),
    captures: backup.captures.map(item => revive('captures', item, deletions)),
    decisions: backup.decisions.map(item => revive('decisions', item, deletions)),
  }
}
