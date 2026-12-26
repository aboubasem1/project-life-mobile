/**
 * Waits a moment so quick edits become one upload. A phone stops timers as soon as the app
 * is left, so a waiting change is uploaded right then. If that is cut off, the next pull catches up.
 */
export function delayedPush(push: () => void, delayMs: number): { schedule: () => void; stop: () => void } {
  let timer: ReturnType<typeof setTimeout> | null = null
  const cancel = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }
  const flush = () => {
    if (timer === null) return
    cancel()
    push()
  }
  const onVisibility = () => { if (document.visibilityState === 'hidden') flush() }
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', flush)
  return {
    schedule: () => {
      cancel()
      timer = setTimeout(flush, delayMs)
    },
    stop: () => {
      cancel()
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', flush)
    },
  }
}
