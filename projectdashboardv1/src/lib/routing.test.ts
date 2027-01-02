import { describe, expect, it } from 'vitest'
import { hashFromView, viewFromHash, VIEW_LABELS, peekAppAction, viewForAction, SHORTCUT_RECIPES, hashFromStudiosSection, studiosSectionFromHash, studiosSectionFromPath } from './routing'

describe('lab routes', () => {
  it('uses Lab as the single home for overview, data and plan', () => {
    expect(viewFromHash('#/plan')).toBe('plan')
    expect(viewFromHash('#/lab/plan')).toBe('plan')
    expect(viewFromHash('#/checkin')).toBe('progress')
    expect(viewFromHash('#/labor')).toBe('dashboardPlus')
    expect(viewFromHash('#/lab/daten')).toBe('dashboardPlus')
    expect(viewFromHash('#/lab/daten/todos')).toBe('dashboardPlus')
    expect(VIEW_LABELS.plan).toBe('Plan')
    expect(VIEW_LABELS.checkin).toBe('Lab')
    expect(VIEW_LABELS.progress).toBe('Rückblick')
    expect(hashFromView('progress')).toBe('#/lab')
    expect(viewFromHash('#/verlauf')).toBe('progress')
    expect(viewFromHash('#/lab')).toBe('progress')
    expect(viewFromHash('#/heute')).toBe('today')
    expect(viewFromHash('#/run')).toBe('run')
    expect(viewFromHash('#/generational-run')).toBe('run')
    expect(VIEW_LABELS.run).toBe('Generational Run')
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

describe('studios routes', () => {
  it('resolves the overview and its sections', () => {
    expect(viewFromHash('#/studios')).toBe('studios')
    expect(viewFromHash('#/studios/lernen')).toBe('studios')
    expect(viewFromHash('#/studios/unknown')).toBe('studios')
    expect(viewFromHash('#/lab/plan')).toBe('plan')
    expect(VIEW_LABELS.studios).toBe('Studios')
    expect(hashFromView('studios')).toBe('#/studios')
    expect(hashFromStudiosSection()).toBe('#/studios')
    expect(hashFromStudiosSection('learning')).toBe('#/studios/lernen')
    expect(hashFromStudiosSection('creative')).toBe('#/studios/kreativ')
    expect(hashFromStudiosSection('agents')).toBe('#/studios/agenten')
  })

  it('reads the section from path and hash', () => {
    expect(studiosSectionFromPath('/studios/lernen')).toBe('learning')
    expect(studiosSectionFromPath('/studios/learning')).toBe('learning')
    expect(studiosSectionFromPath('/studios/kreativ')).toBe('creative')
    expect(studiosSectionFromPath('/studios/agenten')).toBe('agents')
    expect(studiosSectionFromPath('/studios/unknown')).toBeUndefined()
    expect(studiosSectionFromPath('/lab/plan')).toBeUndefined()
    expect(studiosSectionFromHash('#/studios/agenten')).toBe('agents')
    expect(studiosSectionFromHash('#/studios')).toBeUndefined()
  })
})
