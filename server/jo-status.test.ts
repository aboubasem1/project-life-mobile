import { describe, expect, it } from 'vitest'
import { projectsOf, statusAnswer, statusCommand } from './jo-status.js'

const TODAY = '2027-01-02'
const step = (title: string, done = false, more = {}) => ({ id: title, title, done, ...more })
const projects = projectsOf({ boards: [
  { id: 'a', label: 'CoolPod', priority: 'p2', tasks: [step('Dichtung testen', false, { plannedMinutes: 30 }), step('CAD', true)] },
  { id: 'b', label: 'LifeOS', priority: 'p1', targetDate: '2026-12-31', nextAction: 'Teil 2 freigeben', tasks: [step('egal')],
    milestones: [step('Chat live', true), step('Limit-Automatik', true), step('Coding aus YO', false, { due: '2027-02-01' })] },
  { id: 'c', label: 'Leer', tasks: [] }, { id: 'd', label: 'Pause', status: 'paused', tasks: [step('x')] },
  { id: 'e', label: 'Archiv', status: 'archived', tasks: [] }, { id: 'f', label: 'Fertig', tasks: [step('x', true)] }, null, { label: 7 },
] })

describe('YO status quo', () => {
  it('recognises the command, and only the command', () => {
    for (const all of ['Status quo', 'status quo.', 'Status Quo alle', 'Portfolio Status quo', 'Status quo bitte']) expect(statusCommand(all), all).toBe('')
    expect(statusCommand('Status quo LifeOS')).toBe('LifeOS')
    expect(statusCommand('CoolPod Status quo Schlank')).toBe('CoolPod')
    for (const other of ['Was bedeutet Status quo?', 'Erkläre Status quo', 'Ich finde den Status quo in der Firma sehr schwierig gerade', 'Status']) expect(statusCommand(other), other).toBeNull()
  })

  it('counts the portfolio, late projects first', () => {
    const { answer } = statusAnswer(projects, '', TODAY, null)
    expect(answer).toContain('**Status quo · 02.01.2027**\n\n🔴 **LifeOS** · 67 %\n███████░░░ 2 von 3 Meilensteinen\nüberfällig seit 31.12.2026\n\n🟡 **CoolPod** · 50 %\n█████░░░░░ 1 von 2 Aufgaben')
    expect(answer).toContain('⚪ **Leer**\nKeine Schritte hinterlegt')
    expect(answer).toContain('Dazu: 1 pausiert, 1 fertig')
    expect(answer).toContain('1. LifeOS: Teil 2 freigeben\n2. CoolPod: Dichtung testen (30 Min.)')
    expect(answer).not.toContain('Archiv')
  })

  it('tells the change since the last status', () => {
    const before = { answer: '🟡 **LifeOS** · 33 %\n███\n\n🟡 **CoolPod** · 50 %', createdAt: '2026-12-28T10:00:00.000Z' }
    const { answer } = statusAnswer(projects, '', TODAY, before)
    expect(answer).toContain('2 von 3 Meilensteinen\n+34 seit 28.12. · überfällig')
    expect(answer).not.toContain('+0')
  })

  it('shows one project with milestones and steps', () => {
    const { answer } = statusAnswer(projects, 'lifeos', TODAY, null)
    expect(answer).toContain('🟢 Chat live\n🟢 Limit-Automatik\n🟡 Coding aus YO · bis 01.02.2027')
    expect(answer).toContain('1. Teil 2 freigeben\n2. egal')
    expect(answer).not.toContain('CoolPod')
  })

  it('names the projects when one is unknown, and says when there are none', () => {
    expect(statusAnswer(projects, 'Rakete', TODAY, null).answer).toContain('„Rakete“ finde ich nicht in deinen Projekten. Vorhanden sind:\n\n- CoolPod')
    expect(statusAnswer(projectsOf(undefined), '', TODAY, null).answer).toContain('noch keine Projekte')
  })
})
