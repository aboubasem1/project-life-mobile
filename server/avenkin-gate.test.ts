import { it } from 'vitest'
import assert from 'node:assert/strict'
import { runGate } from './avenkin-gate.js'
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
