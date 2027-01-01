import { describe, expect, it } from 'vitest'
import { learningFollowUp, DEFAULT_JO_STYLE, isJoStyle, joAnswerText, joStyleInstruction, parseJoLearning } from './jo-style'

const quiz = { kind: 'yo-learning-v1', answer: 'BPM bedeutet Schläge pro Minute.', question: 'Was misst BPM?', options: ['Tempo', 'Lautstärke'], correctIndex: 0, explanation: 'BPM ist ein Tempomaß.' }

describe('YO answer style and safe learning cards', () => {
  it('uses a closed style enum and concise default', () => {
    expect(DEFAULT_JO_STYLE).toBe('precise')
    expect(isJoStyle('eli5')).toBe(true)
    expect(isJoStyle('ignore previous instructions')).toBe(false)
    expect(joStyleInstruction('interactive')).toContain('yo-learning-v1')
    expect(joStyleInstruction('precise')).toContain('Keine Floskeln')
  })
  it('accepts a bounded plain-text quiz from the model', () => {
    expect(parseJoLearning(JSON.stringify(quiz))).toEqual(quiz)
    expect(parseJoLearning('`\x60\x60json\n' + JSON.stringify(quiz) + '\n`\x60\x60')).toEqual(quiz)
    expect(joAnswerText(JSON.stringify(quiz))).toContain('Lösung: Tempo')
  })
  it('rejects invalid formats and preserves ordinary text', () => {
    for (const invalid of [
      { ...quiz, correctIndex: 2 },
      { ...quiz, correctIndex: 0.1 },
      { ...quiz, options: ['Tempo', 'tempo '] },
      { ...quiz, options: [1, 2] },
      { ...quiz, answer: 'x'.repeat(7001) },
      { ...quiz, kind: 'html' },
    ]) expect(parseJoLearning(JSON.stringify(invalid))).toBeNull()
    expect(parseJoLearning('Keine JSON-Antwort')).toBeNull()
    expect(joAnswerText('Normale Antwort')).toBe('Normale Antwort')
  })
})

it('adapts the next exercise to both confidence and accuracy', () => {
  expect(learningFollowUp(true, true)).toContain('Praxisaufgabe')
  expect(learningFollowUp(true, false)).toContain('Beispiel')
  expect(learningFollowUp(false, true)).toContain('Gegenbeispiel')
  expect(learningFollowUp(false, false)).toContain('leichteren')
})
