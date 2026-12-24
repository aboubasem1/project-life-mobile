import { describe, expect, it } from 'vitest'
import {
  devicePushesSnapshots,
  deviceRoleFromWidth,
  homeView,
  PHONE_MAX_WIDTH_PX,
  resolveLaunchView,
  surfaceOpensMorningGate,
  surfacesByPlacement,
  viewForSurface,
} from './deviceRole'

function ids(role: 'phone' | 'desktop', placement: 'primary' | 'secondary') {
  return surfacesByPlacement(role, placement).map(surface => surface.id)
}

describe('device role', () => {
  it('treats the existing 860px layout breakpoint as the phone', () => {
    expect(PHONE_MAX_WIDTH_PX).toBe(860)
    expect(deviceRoleFromWidth(390)).toBe('phone')
    expect(deviceRoleFromWidth(860)).toBe('phone')
    expect(deviceRoleFromWidth(861)).toBe('desktop')
    expect(deviceRoleFromWidth(1280)).toBe('desktop')
  })

  it.each(['desktop', 'phone'] as const)('opens Today and keeps the core destinations visible on %s', role => {
    expect(homeView(role)).toBe('today')
    expect(surfaceOpensMorningGate(role)).toBe(role === 'phone')
    expect(devicePushesSnapshots(role)).toBe(role === 'phone')
    expect(ids(role, 'primary')).toEqual(['tracking', 'files', 'arrangement', 'knowledge'])
    expect(ids(role, 'secondary')).toEqual(['overview', 'run', 'settings'])
  })

  it('maps surfaces onto the existing views', () => {
    expect(viewForSurface('overview')).toBe('progress')
    expect(viewForSurface('knowledge')).toBe('knowledge')
    expect(viewForSurface('arrangement')).toBe('dashboardPlus')
    expect(viewForSurface('files')).toBe('inbox')
    expect(viewForSurface('tracking')).toBe('today')
    expect(viewForSurface('run')).toBe('run')
    expect(viewForSurface('settings')).toBeNull()
  })

  it('uses the role only when the address has no explicit view', () => {
    expect(resolveLaunchView('desktop', '')).toBe('today')
    expect(resolveLaunchView('desktop', '#')).toBe('today')
    expect(resolveLaunchView('desktop', '#/')).toBe('today')
    expect(resolveLaunchView('phone', '')).toBe('today')
    expect(resolveLaunchView('phone', '/')).toBe('today')
    expect(resolveLaunchView('desktop', '#/heute')).toBe('today')
    expect(resolveLaunchView('phone', '#/lab')).toBe('progress')
    expect(resolveLaunchView('phone', '#/knowledge')).toBe('knowledge')
    expect(resolveLaunchView('desktop', '#/wissen')).toBe('knowledge')
  })
})
