import { describe, expect, it } from 'vitest'
import { convertCapture, createCapture } from '../lifeos/domain.js'
import { applyConvertToDashboard } from '../lifeos/dashboardBridge.js'
import { emptyLifeOsState } from '../lifeos/store.js'
import { parsePlanningTime } from '../timeCapacity.js'
import { applyDecisionBatch, batchFromPreview, previewFromBatch } from './actions.js'
import { parseDueDate, taskPlanTime } from './decisions/task.js'
import { runLocalCaptureDecision } from './engine.js'

const NOW = new Date('2026-09-21T08:00:00.000Z')
const TODAY = '2026-09-21'
const emptyDashboard = () => ({ focusTodos: [], boards: [], goals: [] })

function decideText(content: string) {
  return runLocalCaptureDecision(
    { id: 'plan-1', source: 'quick_add', content, timestamp: NOW.toISOString() },
    { now: NOW, flags: { autoActionsEnabled: true, jevEnabled: false, llmFallbackEnabled: false } },
  )
}

function save(batch: ReturnType<typeof decideText>) {
  return applyDecisionBatch({
    batch, lifeOs: emptyLifeOsState(), dashboard: emptyDashboard(),
    autoActionsEnabled: true, confirmedByUser: true, today: TODAY,
  }).dashboard.focusTodos
}

describe('planned date of captured tasks', () => {
  it('stores the recognised date and time in the format the planner reads', () => {
    const [task] = save(decideText('Zahnarzt anrufen morgen 10 Uhr'))
    expect(task.time).toBe('2026-09-22 10:00')
    expect(parsePlanningTime(task.time, TODAY)).toEqual({ date: '2026-09-22', start: 600 })
  })

  it('keeps the date when the batch is rebuilt from the preview', () => {
    const content = 'Zahnarzt anrufen morgen 10 Uhr'
    const batch = batchFromPreview(previewFromBatch(decideText(content)), { content })
    expect(save(batch)[0].time).toBe('2026-09-22 10:00')
  })

  it('keeps the date of a sentence without a typical task word', () => {
    expect(save(decideText('Paket morgen abholen'))[0].time).toBe('2026-09-22')
    expect(save(decideText('Paket übermorgen abholen'))[0].time).toBe('2026-09-23')
  })

  it('stores no plan without a date', () => {
    expect(save(decideText('Zahnarzt anrufen'))[0].time).toBe('')
  })

  it('keeps the date when a capture is converted later from the inbox', () => {
    const content = 'Zahnarzt anrufen morgen 10 Uhr'
    const capture = {
      ...createCapture({ raw: content }),
      targetType: 'task' as const,
      status: 'classified' as const,
      decisionPreview: previewFromBatch(decideText(content)),
    }
    expect(applyConvertToDashboard(emptyDashboard(), convertCapture(capture), TODAY).focusTodos[0].time).toBe('2026-09-22 10:00')
  })

  it('recognises übermorgen', () => {
    expect(parseDueDate('Übermorgen Paket abholen', NOW)).toBe('2026-09-23')
    expect(parseDueDate('Paket übermorgen abholen', NOW)).toBe('2026-09-23')
    expect(parseDueDate('Paket morgen abholen', NOW)).toBe('2026-09-22')
  })

  // NOW is a Monday.
  it.each([
    ['Freitag Zahnarzt anrufen', '2026-09-25'],
    ['Freitag morgen Zahnarzt anrufen', '2026-09-25'],
    ['Zahnarzt am Dienstagabend anrufen', '2026-09-22'],
    ['Montag Zahnarzt anrufen', '2026-09-28'],
    ['heute Rechnung vom 12.3. zahlen', '2026-09-21'],
    ['morgen Rechnung vom 12.3. zahlen', '2026-09-22'],
    ['am 12.10. Zahnarzt anrufen', '2026-10-12'],
    ['Steuer bis 12. März machen', '2027-03-12'],
    ['Freitag, 2.10.2026 Zahnarzt', '2026-10-02'],
    ['am 2.10.26 Zahnarzt', '2026-10-02'],
    ['Morgen Präsentation für Freitag fertig machen', '2026-09-22'],
    ['Morgen Tickets für den 12.10. buchen', '2026-09-22'],
    ['Übermorgen den Einkauf für Samstag und Sonntag erledigen', '2026-09-23'],
    ['Rechnung 20.9. bezahlen', undefined],
    ['nächste Woche Freitag Zahnarzt', undefined],
    ['Freitag in zwei Wochen Zahnarzt', undefined],
    ['jeden zweiten Freitag Müll rausbringen', undefined],
    ['vom 12.-14.10. Urlaub', undefined],
    ['nächsten Freitag Zahnarzt', undefined],
    ['jeden Freitag Müll rausbringen', undefined],
    ['freitags Müll rausbringen', undefined],
    ['Freitag oder Samstag Zahnarzt', undefined],
    ['am 31.2. Zahnarzt', undefined],
    ['am 1.1.2026 Zahnarzt', undefined],
    ['Version 1.2.3 programmieren', undefined],
    ['14.15 Uhr anrufen', undefined],
  ])('reads weekdays and calendar dates: %s', (text, expected) => {
    expect(parseDueDate(text, NOW)).toBe(expected)
  })

  it('keeps the calendar day across the clock change', () => {
    expect(parseDueDate('Montag anrufen', new Date('2026-10-24T22:30:00.000Z'))).toBe('2026-10-26')
  })

  it('does not split a task at the dot of a date', () => {
    const tasks = save(decideText('Am 12.10. Zahnarzt anrufen um 10 Uhr'))
    expect(tasks.map(task => task.time)).toEqual(['2026-10-12 10:00'])
  })

  it.each([
    ['Zahnarzt anrufen um 10:30. Milch kaufen.'],
    ['Steuer fertig machen für 2025. Filter bestellen.'],
  ])('still splits two sentences after a number: %s', text => {
    expect(decideText(text).items).toHaveLength(2)
  })

  it.each([
    ['um 9 Uhr', '2026-09-22 09:00'],
    ['um 10:30', '2026-09-22 10:30'],
    ['14.15 Uhr', '2026-09-22 14:15'],
    ['8 Uhr 45', '2026-09-22 08:45'],
    ['ohne Uhrzeit', '2026-09-22'],
    ['von 10 bis 12 Uhr', '2026-09-22'],
    ['10-12 Uhr', '2026-09-22'],
    ['10:00 - 12:00', '2026-09-22'],
    ['um 9 Uhr oder 11 Uhr', '2026-09-22'],
    ['25 Uhr', '2026-09-22'],
    ['1:30 Stunden lernen', '2026-09-22'],
  ])('reads only one clear time: %s', (text, expected) => {
    expect(taskPlanTime(text, '2026-09-22')).toBe(expected)
  })

  it('ignores a time without a date', () => {
    expect(taskPlanTime('um 9 Uhr', undefined)).toBe('')
  })
})
