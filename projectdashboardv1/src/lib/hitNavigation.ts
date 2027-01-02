// Pure keyboard navigation for an inline search result list.

/** Direction of movement through a result list: -1 earlier, 1 later. */
export type HitStep = -1 | 1

/**
 * Returns the next selected index for a list of `count` items.
 * A `null` selection means nothing is marked yet: moving down starts at the
 * first item, moving up at the last. The result is clamped to the list bounds
 * and is `null` when there is nothing to select.
 */
export function moveHitSelection(current: number | null, count: number, step: HitStep): number | null {
  if (count <= 0) return null
  if (current === null) return step > 0 ? 0 : count - 1
  const next = current + step
  if (next < 0) return 0
  if (next >= count) return count - 1
  return next
}
