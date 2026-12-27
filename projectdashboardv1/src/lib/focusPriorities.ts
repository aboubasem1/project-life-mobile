/** Today's priority order comes from the existing daily anchors, including completed ones.
 * Limit before filtering by completion so closing a task never pulls in a sixth.
 */
export const FOCUS_PRIORITY_LIMIT = 5

export function selectFocusPriorities(anchors: readonly string[], done: readonly boolean[]) {
  return anchors
    .slice(0, FOCUS_PRIORITY_LIMIT)
    .map((title, index) => ({ index, title, done: Boolean(done[index]) }))
    .filter(item => item.title.trim().length > 0)
}
