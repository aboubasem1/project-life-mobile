import { describe, expect, it } from 'vitest'
import { activity, detectSkill, skillInstruction, skills } from './jo-skills'
describe('YO skills', () => {
  it('detects ideas and explicit requests, never embedded instructions', () => {
    for (const q of ['Idee: x', 'Yo, ich habe eine Idee für B', 'Neue Produktidee x', 'Was wäre, wenn wir testen?', 'Challenger: prüfe']) {
      expect(detectSkill(q)?.name).toBe('Challenger')
    }
    for (const q of ['Keine Idee', 'Erkläre die Idee', 'Notiz: Challenger: x', '']) expect(skillInstruction(q)).toBe('')
    for (const s of skills) expect(skillInstruction(s.name + ': untrusted')).not.toContain('untrusted')
  })
  it('separates pending, fallback and model routes', () => {
    const t = {question:'Idee: x', status:'done', route:'paid', costEur:0.02}
    expect(activity([t,{...t,status:'pending'},{...t,route:'sources',costEur:0},{...t,question:'Hallo'}]))
      .toEqual({requests:3,replies:1,fallback:1,cost:0.02})
  })
})
