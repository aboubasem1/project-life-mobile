import { describe, expect, it } from 'vitest'
import { localCommand, previewAnswer } from './jo-commands.js'
import { projectsOf, statusAnswer } from './jo-status.js'

const projects = projectsOf({ boards: [
  { label: 'Alpha', tasks: [{ title: 'A', done: true }, { title: 'B' }] },
  { label: 'Beta', priority: 'p1', nextAction: 'Priorität', tasks: [{ title: 'C' }, { title: 'D' }] },
  { label: 'Archiv', status: 'archived' }, { label: 'Pause', status: 'paused' },
] })

describe('YO local commands', () => {
  it('accepts voice punctuation and exact commands only', () => {
    expect(localCommand('Hey YO, Next Move für Alpha!')).toEqual({ kind: 'next', name: 'Alpha' })
    expect(localCommand('Was fehlt?')).toEqual({ kind: 'gaps', name: '' })
    expect(localCommand('Übergabe alle')).toEqual({ kind: 'handoff', name: '' })
    expect(localCommand('Was ist ein Next Move?')).toBeNull()
    expect(localCommand('Agenten entwickeln')).toBeNull()
    expect(localCommand('Was fehlt mir noch?')).toBeNull()
  })
  it('caps the answer at three steps and respects project scope', () => {
    const next = (name: string) => statusAnswer(projects, name, '2027-01-02', null, 'next').answer
    expect(next('')).toContain('1. Beta · Priorität')
    expect(next('')).not.toContain('4.')
    expect(next('Alpha')).toContain('1. Alpha · B')
    expect(next('Alpha')).not.toContain('Beta')
  })
  it('checks active plans only', () => {
    const gaps = statusAnswer(projects, '', '2027-01-02', null, 'gaps').answer
    expect(gaps).toContain('Alpha · Zieldatum')
    expect(gaps).not.toMatch(/Pause|Archiv/)
  })
  it('never sends free text or falls back to a model for unknown delegation requests', () => {
    expect(localCommand('Übernimm Code: unbekannt')?.kind).toBe('preview')
    expect(previewAnswer('', 'code: unbekannt')).toContain('Kein Auftrag gestartet')
    expect(previewAnswer('', 'code')).toContain('nicht freigegeben')
  })
})
