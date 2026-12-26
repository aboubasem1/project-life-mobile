import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { delayedPush } from './delayedPush'

let page: EventTarget & { visibilityState: string }
let win: EventTarget

beforeEach(() => {
  vi.useFakeTimers()
  page = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  win = new EventTarget()
  vi.stubGlobal('document', page)
  vi.stubGlobal('window', win)
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

const hide = () => { page.visibilityState = 'hidden'; page.dispatchEvent(new Event('visibilitychange')) }

it('collects quick changes into one upload', () => {
  const push = vi.fn()
  const { schedule } = delayedPush(push, 600)
  schedule(); vi.advanceTimersByTime(400); schedule(); vi.advanceTimersByTime(400)
  expect(push).not.toHaveBeenCalled()
  vi.advanceTimersByTime(200)
  expect(push).toHaveBeenCalledTimes(1)
})

it('uploads a waiting change at once when the app goes to the background', () => {
  const push = vi.fn()
  const { schedule } = delayedPush(push, 600)
  schedule(); hide(); win.dispatchEvent(new Event('pagehide'))
  expect(push).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(5_000)
  expect(push).toHaveBeenCalledTimes(1)
})

it('sends nothing when nothing changed or after it was stopped', () => {
  const push = vi.fn()
  const { schedule, stop } = delayedPush(push, 600)
  hide()
  schedule(); stop(); hide(); vi.advanceTimersByTime(5_000)
  expect(push).not.toHaveBeenCalled()
})
