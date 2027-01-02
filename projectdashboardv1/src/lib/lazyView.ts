import { createElement, lazy, useState, type ComponentType } from 'react'

const RELOADED_KEY = 'life-os-v1-chunk-reload'
const RETRY_AFTER_MS = 60_000

export type ChunkReloadHost = {
  storage: Pick<Storage, 'getItem' | 'setItem'>
  now: () => number
  reload: () => void
}

/**
 * After a deployment an open app still asks for files of the old version. One reload fetches the new one.
 * Returns false when that was just tried or cannot be remembered, so a real fault never ends in a reload loop.
 */
export function reloadForNewVersion(host: ChunkReloadHost): boolean {
  try {
    const last = Number(host.storage.getItem(RELOADED_KEY)) || 0
    if (host.now() - last < RETRY_AFTER_MS) return false
    host.storage.setItem(RELOADED_KEY, String(host.now()))
  } catch {
    return false
  }
  host.reload()
  return true
}

const preloads: Array<() => Promise<unknown>> = []

/**
 * Like React.lazy, but a view that is already loaded appears at once. React.lazy always shows the
 * loading text first and then keeps it for about 0.3 seconds.
 */
export function lazyView<M, P extends object>(load: () => Promise<M>, pick: (module: M) => ComponentType<P>) {
  let loaded: ComponentType<P> | undefined
  const fetchView = () => load().then(module => {
    loaded = pick(module)
    return { default: loaded }
  })
  // React.lazy itself works with unchecked props. LazyView below checks them.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const Lazy: ComponentType<any> = lazy<ComponentType<any>>(() => fetchView().catch((error: unknown) => {
    const reloading = navigator.onLine && reloadForNewVersion({
      storage: window.sessionStorage,
      now: Date.now,
      reload: () => window.location.reload(),
    })
    if (!reloading) throw error
    return new Promise<never>(() => {})
  }))
  preloads.push(fetchView)
  return function LazyView(props: P) {
    // Chosen once per mount. A later switch would throw away what was typed into the view.
    const [View] = useState<ComponentType<P>>(() => loaded ?? Lazy)
    return createElement(View, props)
  }
}

/** Fetches the views in the background. A failure stays silent here, opening the view tries again. */
export async function preloadViews(): Promise<void> {
  for (const preload of preloads) await preload().catch(() => undefined)
}
