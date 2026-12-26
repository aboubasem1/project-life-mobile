import { describe, expect, it } from 'vitest'
import { buildDelegateCommand, slugifyRequestName } from './agentControl'

describe('slugifyRequestName', () => {
  it('produces a name delegate.sh accepts', () => {
    const name = slugifyRequestName('Lern-Studio Navigation', new Date(2026, 11, 26))
    expect(name).toMatch(/^[a-z0-9-]{8,64}$/)
    expect(name).toBe('lern-studio-navigation-1226')
  })

  it('keeps umlauts readable and clamps long input', () => {
    expect(slugifyRequestName('Kreative Übersetzungen fürs Studio', new Date(2026, 0, 5)))
      .toBe('kreative-uebersetzungen-fuers-studio-0105')
    expect(slugifyRequestName('x'.repeat(200), new Date(2026, 0, 1)).length).toBeLessThanOrEqual(64)
  })

  it('falls back to a date name when the text is empty', () => {
    const name = slugifyRequestName('  ', new Date(2026, 4, 9))
    expect(name).toMatch(/^[a-z0-9-]{8,64}$/)
    expect(name).toBe('agent-0509')
  })
})

describe('buildDelegateCommand', () => {
  it('builds the start command for the existing delegate script', () => {
    expect(buildDelegateCommand({ name: 'lern-nav-1226' }))
      .toBe('infrastructure/delegate/delegate.sh start lern-nav-1226 brief.txt')
  })

  it('adds the stronger model and the source branch only when set', () => {
    expect(buildDelegateCommand({ name: 'lern-nav-1226', strong: true }))
      .toBe('infrastructure/delegate/delegate.sh start lern-nav-1226 brief.txt strong')
    expect(buildDelegateCommand({ name: 'lern-nav-1226', ref: 'feature/yo-home-launcher' }))
      .toBe('REF=feature/yo-home-launcher infrastructure/delegate/delegate.sh start lern-nav-1226 brief.txt')
  })
})
