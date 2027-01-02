import { describe, expect, it } from 'vitest'
import { formatEur, joLimitUntil, memoText, routeLabel, type JoTurn } from './jo-chat'

const turn: JoTurn = {
  id: '1', parentId: null, question: 'Wie lange?', answer: 'Sechs Stunden [1]', status: 'done', route: 'free', model: 'm:free', costEur: 0,
  private: false, inherited: false, sources: [{ id: 'a', title: 'Kühlkonzept', snippet: '', date: '' }], notice: null, createdAt: '',
}

describe('jo chat labels', () => {
  it('shows route and cost', () => {
    expect(routeLabel(turn)).toBe('Gratis-Modell · m:free · 0 €')
    expect(routeLabel({ ...turn, route: 'sources' })).toBe('Nur Fundstellen · 0 €')
    expect(routeLabel({ ...turn, route: 'paid', model: 'gpt', costEur: 0.004 })).toBe('gpt · unter 1 Cent')
    expect(formatEur(0.0123).replace(/\s/g, ' ')).toBe('0,01 €')
  })
  it('names the end of a limit', () => {
    const now = new Date(2027, 0, 2, 12)
    expect(joLimitUntil(new Date(2027, 0, 2, 16, 30).toISOString(), now)).toBe('ab 16:30')
    expect(joLimitUntil(new Date(2027, 0, 4, 9).toISOString(), now)).toMatch(/^ab Mo.* 04\.01\.? 09:00$/)
    expect([null, 'x', new Date(2027, 0, 1).toISOString()].map(value => joLimitUntil(value, now))).toEqual(['', '', ''])
  })
  it('keeps the origin in a memo', () => {
    expect(memoText(turn)).toBe('Frage an YO: Wie lange?\n\nSechs Stunden [1]\n\nQuellen:\n[1] Kühlkonzept\n\nAntwort von: m:free')
  })
})
