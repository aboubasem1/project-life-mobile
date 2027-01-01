import { it } from 'vitest'
import assert from 'node:assert/strict'
import { runGate, gateConversation } from './avenkin-gate.js'
import { DEFAULT_MORNING_RITUAL, MORNING_RITUAL_STEP_IDS } from '../projectdashboardv1/src/lib/morningGate.js'
import type { SyncSnapshot } from './sync-store.js'

function walk(gate: string, snapshot: SyncSnapshot) {
  const date = '2026-12-28'
  for (let n = 0; n < 100; n++) {
    const { status } = runGate(snapshot, date, { gate })
    if (status.complete) return snapshot
    const prompt = status.prompt
    const answer = prompt.includes('Kilogramm') ? '64,5' : prompt.includes('Stunden') ? '7,5'
      : prompt.includes('Abendnotiz') ? 'memo:Test' : status.choices![0]
    const args = { gate, cursor: status.cursor, answer }
    assert.equal(runGate(snapshot, '2026-12-29', args).snapshot, undefined)
    const result = runGate(snapshot, date, args)
    assert.ok(result.snapshot, prompt)
    assert.equal(result.snapshot.revision, snapshot.revision + 1)
    assert.equal(runGate(result.snapshot, date, args).snapshot, undefined)
    if (prompt.includes('Abendnotiz')) assert.equal(result.memo, 'Test')
    snapshot = result.snapshot
  }
  throw Error('Gate did not finish')
}
it('resumes all morning steps, confirms only configured doses and keeps the entry', () => {
  const snapshot = walk('morning', {
    revision: 0, updatedAt: '', entries: [{ date: '2026-12-28', journalText: 'keep' }],
    settings: { morningRitual: { ...DEFAULT_MORNING_RITUAL, hiddenSteps: [], stepOrder: [...MORNING_RITUAL_STEP_IDS] } },
    dashboardPlus: { medications: [{ id: 'm', name: 'Test', dosage: 'A', doseOptions: ['A', 'B'] }], supplements: [{ id: 's', name: 'S' }] },
  })
  const p = snapshot.morningRitualProgress as { done: string[] }
  assert.deepEqual([...p.done].sort(), [...MORNING_RITUAL_STEP_IDS].sort())
  assert.equal((snapshot.entries[0] as { weightKg: number }).weightKg, 64.5)
  assert.equal((snapshot.entries[0] as { journalText: string }).journalText, 'keep')
  assert.equal((snapshot.dashboardPlus as { medications: { selectedDose: string }[] }).medications[0].selectedDose, 'A')
})
it('completes evening care, three rounds and custom prep before explicit close', () => {
  const snapshot = walk('evening', { revision: 0, updatedAt: '', entries: [{ date: '2026-12-28',
    eveningGate: { preparationItems: [{ id: 'test', label: 'Test' }], careOptions: { backBpo: true, whitening: true } } }] })
  const entry = snapshot.entries[0] as { dayClosedAt: string; eveningGate: { completedAt: string; breathingRounds: number; careChecked: string[]; preparationItems: { done: boolean }[] } }
  assert.ok(entry.dayClosedAt)
  assert.equal(entry.dayClosedAt, entry.eveningGate.completedAt)
  assert.equal(entry.eveningGate.breathingRounds, 3)
  assert.equal(entry.eveningGate.careChecked.length, 6)
  assert.ok(entry.eveningGate.preparationItems[0].done)
})

it('does not infer medication or close the day on generic completion', () => {
  const date = '2026-12-28'
  const snapshot = { revision: 1, updatedAt: '', entries: [{ date, eveningGate: { done: ['windDown', 'shower', 'skinSmile', 'breathing', 'prepare', 'preRoll', 'memo'] } }],
    settings: { morningRitual: { ...DEFAULT_MORNING_RITUAL, stepOrder: [...MORNING_RITUAL_STEP_IDS], hiddenSteps: [] } },
    dashboardPlus: { medications: [{ id: 'm', name: 'Test', dosage: 'A', doseOptions: ['A', 'B'] }] } }
  for (const gate of ['morning', 'evening']) {
    const { cursor } = runGate(snapshot, date, { gate }).status
    assert.ok(cursor)
    for (const answer of ['done', 'taken:C', 'yes']) {
      assert.equal(runGate(snapshot, date, { gate, cursor, answer }).snapshot, undefined)
    }
  }
})

it('previews without writing, repeats locally and commits one block atomically', () => {
  const snapshot = { revision: 5, entries: [], updatedAt: '' }
  const talk = (args: object) => gateConversation(snapshot, '2026-12-28', { gate: 'evening', ...args })
  const plan = talk({})
  const questions = (plan.status as { questions: { cursor: string; choices: string[] }[] }).questions
  assert.ok(questions.length > 10)
  assert.equal(plan.snapshot, undefined)
  for (const answer of ['Wie bitte?', 'Kannst du die Frage nochmal wiederholen?', 'Was meinst du damit?']) {
    assert.deepEqual(talk({ cursor: questions[0].cursor, answer }), plan)
  }
  const answers = questions.map(q => ({ cursor: q.cursor, answer: q.choices[0] ?? 'memo:Test' }))
  assert.equal(talk({ answers: [...answers.slice(0, 3), answers[0]] }).snapshot, undefined)
  assert.equal(talk({ answers: [answers[0], { ...answers[1], answer: 'nochmal' }] }).snapshot, undefined)
  const result = talk({ answers })
  assert.equal(result.snapshot?.revision, 6)
  assert.equal(result.memo, 'Test')
  assert.equal((result.status as { complete: boolean }).complete, true)
  assert.deepEqual(snapshot, { revision: 5, entries: [], updatedAt: '' })
})

it('accepts a partial morning block and returns only remaining questions', () => {
  const snapshot = { revision: 1, entries: [], updatedAt: '' }
  const date = '2026-12-28'
  const gate = 'morning'
  const plan = gateConversation(snapshot, date, { gate })
  const questions = (plan.status as { questions: { cursor: string }[] }).questions
  const answers = ['later', 'Gut', 'Okay', '7,5', 'nein', '65'].map((answer, i) => ({ cursor: questions[i].cursor, answer }))
  const result = gateConversation(snapshot, date, { gate, answers })
  assert.ok(result.snapshot)
  assert.equal((result.snapshot.entries[0] as { weightKg: number }).weightKg, 65)
  assert.equal((result.status as { cursor: string }).cursor, questions[6].cursor)
  assert.equal(gateConversation(result.snapshot, date, { gate, answers }).snapshot, undefined)
})

it('preserves old events, accepts German units, rejects stale blocks and identifies a correction', () => {
  const date = '2026-12-29'
  const gate = 'morning'
  const old = { id: 'keep', type: 'entry_patch', date, source: 'ui', changes: { steps: 100 },
    occurredAt: '2026-12-29T04:00:00Z', recordedAt: '2026-12-29T04:00:00Z' }
  const original = { entries: [], dailyEvents: [old], revision: 1, updatedAt: '' }
  const plan = gateConversation(original, date, { gate })
  const questions = (plan.status as { questions: { cursor: string }[] }).questions
  const answers = ['later', 'gut', 'okay', '7,5 Stunden', 'Nein', '65,2 kg'].map((answer, i) => ({ cursor: questions[i].cursor, answer }))
  const invalid = gateConversation(original, date, { gate, answers: [...answers.slice(0, 5), { ...answers[5], answer: 'weiß nicht' }] })
  assert.equal(invalid.snapshot, undefined)
  assert.equal((invalid.status as {position: number}).position, 6)
  assert.equal(gateConversation(original, '2026-12-30', { gate, answers }).snapshot, undefined)
  const result = gateConversation(original, date, { gate, answers })
  assert.ok(result.snapshot)
  assert.ok((result.snapshot.dailyEvents as {id: string}[]).some(e => e.id === 'keep'))
  assert.equal((result.snapshot.entries[0] as {weightKg: number}).weightKg, 65.2)
})
