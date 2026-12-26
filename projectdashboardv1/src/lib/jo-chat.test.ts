import { describe, expect, it } from 'vitest'
import { formatEur, memoText, routeLabel, type JoTurn } from './jo-chat'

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
  it('keeps the origin in a memo', () => {
    expect(memoText(turn)).toBe('Frage an Jo: Wie lange?\n\nSechs Stunden [1]\n\nQuellen:\n[1] Kühlkonzept\n\nAntwort von: m:free')
  })
})
