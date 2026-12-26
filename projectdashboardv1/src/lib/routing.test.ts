import { describe, expect, it } from 'vitest'
import { hashFromView, isProgressHubView, viewFromHash, VIEW_LABELS, peekAppAction, viewForAction, SHORTCUT_RECIPES } from './routing'

describe('progress hub routes', () => {
  it('uses Lab as the single home for overview, data and plan', () => {
    expect(viewFromHash('#/plan')).toBe('plan')
    expect(viewFromHash('#/lab/plan')).toBe('plan')
    expect(viewFromHash('#/checkin')).toBe('progress')
    expect(viewFromHash('#/labor')).toBe('dashboardPlus')
    expect(viewFromHash('#/lab/daten')).toBe('dashboardPlus')
    expect(viewFromHash('#/lab/daten/todos')).toBe('dashboardPlus')
    expect(isProgressHubView('plan')).toBe(true)
    expect(isProgressHubView('checkin')).toBe(false)
    expect(isProgressHubView('dashboardPlus')).toBe(true)
    expect(isProgressHubView('today')).toBe(false)
    expect(VIEW_LABELS.plan).toBe('Lab · Plan')
    expect(VIEW_LABELS.checkin).toBe('Lab')
    expect(VIEW_LABELS.progress).toBe('Rückblick')
    expect(hashFromView('progress')).toBe('#/lab')
    expect(viewFromHash('#/verlauf')).toBe('progress')
    expect(viewFromHash('#/lab')).toBe('progress')
    expect(viewFromHash('#/heute')).toBe('today')
    expect(viewFromHash('#/run')).toBe('run')
    expect(viewFromHash('#/generational-run')).toBe('run')
    expect(VIEW_LABELS.run).toBe('Generational Run')
    expect(isProgressHubView('run')).toBe(false)
    expect(isProgressHubView('progress')).toBe(true)
  })
})

describe('YO shortcut', () => {
  it('opens the chat from the home route without auto-submitting a question', () => {
    const action = peekAppAction('#/heute?action=yo&text=Hallo', '')
    expect(action?.kind).toBe('yo')
    expect(action?.text).toBe('Hallo')
    expect(viewForAction(action!)).toBe('today')
    expect(SHORTCUT_RECIPES.some(recipe => recipe.kind === 'yo')).toBe(true)
  })
})
