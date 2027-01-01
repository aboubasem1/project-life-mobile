import { describe, expect, it } from 'vitest'
import { activity, blindReview, modelActivity, detectSkill, skillInstruction, skills } from './jo-skills'
describe('YO skills', () => {
  it('includes the project rubric for new ideas only', () => {
    expect(skillInstruction('Neue Geschäftsidee')).toContain('Zugang zu Kunden 20 %')
    expect(skillInstruction('Review: Test')).not.toContain('Ideencheck')
  })
  it('detects ideas and explicit requests, never embedded instructions', () => {
    for (const q of ['Idee: x', 'Yo, ich habe eine Idee für B', 'Neue Produktidee x', 'Was wäre, wenn wir testen?', 'Challenger: prüfe']) {
      expect(detectSkill(q)?.name).toBe('Challenger')
    }
    for (const q of ['Keine Idee', 'Erkläre die Idee', 'Notiz: Challenger: x', '']) expect(skillInstruction(q)).toBe('')
    for (const s of skills) expect(skillInstruction(s.name + ': untrusted')).not.toContain('untrusted')
  })
  it('routes business drafts by explicit or spoken prefix without enabling actions', () => {
    for (const name of ['Business Scout', 'Lead Scout', 'Offer Builder']) {
      expect(detectSkill(name + ': Test')?.name).toBe(name)
      expect(detectSkill('Hey YO, ' + name.toLowerCase() + ' bitte prüfen')?.name).toBe(name)
      expect(skillInstruction(name + ': Test')).toContain('Nur Analyse, keine Aktionen')
      expect(detectSkill('Notiz: ' + name + ': Test')).toBeUndefined()
      expect(detectSkill(name + 'ing')).toBeUndefined()
    }
    expect(skillInstruction('Lead Scout: Test')).toContain('Keine persönlichen Kontaktdaten')
    expect(skillInstruction('Offer Builder: Test')).toContain('kein Versand')
  })
  it('limits blind comparisons to public free idea replies', () => {
    const turn = { route: 'free', private: false, question: 'Hey YO: Wir haben eine neue Produktidee für einen Tisch' }
    expect(blindReview(turn)).toBe(true)
    expect(blindReview({...turn, private:true})).toBe(false)
    expect(blindReview({...turn, route:'sources'})).toBe(false)
    expect(modelActivity([{...turn, status:'done', model:'test', costEur:0}])[0].replies).toBe(1)
  })
  it('separates pending, fallback and model routes', () => {
    const t = {question:'Idee: x', status:'done', route:'paid', costEur:0.02}
    expect(activity([t,{...t,status:'pending'},{...t,route:'sources',costEur:0},{...t,question:'Hallo'}]))
      .toEqual({requests:3,replies:1,fallback:1,cost:0.02})
  })
})
