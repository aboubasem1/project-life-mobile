import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { analyzeReelFrames, translateTranscriptToGerman } from './reel-analysis.js'

import { reserveBudget, settleReservation, BudgetPausedError } from './ai-budget.js'
vi.mock('./ai-budget.js', async (original) => ({
  ...await original<typeof import('./ai-budget.js')>(),
  reserveBudget: vi.fn(async () => ({ id: 'reservation' })),
  settleReservation: vi.fn(),
  releaseReservation: vi.fn(),
}))

describe('translateTranscriptToGerman', () => {
  const previousKey = process.env.OPENAI_API_KEY

  beforeEach(() => {
    vi.stubEnv('DEEPINFRA_ENABLED', 'false')
    process.env.OPENAI_API_KEY = 'test-key'
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    if (previousKey == null) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = previousKey
  })

  it('maps a German translation payload without inventing empty text', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ german: 'Hallo Welt', wasAlreadyGerman: false }) } }],
    }), { status: 200 })) as unknown as typeof fetch

    const result = await translateTranscriptToGerman('Hello world', fetchImpl)
    expect(result).toEqual({ german: 'Hallo Welt', wasAlreadyGerman: false })
    expect(fetchImpl).toHaveBeenCalledOnce()
  })

  it('keeps already-German transcripts flagged', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ german: 'Schon deutsch', wasAlreadyGerman: true }) } }],
    }), { status: 200 })) as unknown as typeof fetch

    const result = await translateTranscriptToGerman('Schon deutsch', fetchImpl)
    expect(result.wasAlreadyGerman).toBe(true)
    expect(result.german).toBe('Schon deutsch')
  })

  it('blocks a paid fallback before contacting the provider when the budget is spent', async () => {
    vi.mocked(reserveBudget).mockRejectedValueOnce(new BudgetPausedError('all'))
    const transport = vi.fn()
    await expect(translateTranscriptToGerman('Test', transport)).rejects.toMatchObject({ status: 402 })
    expect(transport).not.toHaveBeenCalled()
  })

  it('retains the estimated charge when the provider response is lost', async () => {
    await expect(translateTranscriptToGerman('Test', vi.fn().mockRejectedValue(new TypeError('network')))).rejects.toMatchObject({ status: 502 })
    expect(settleReservation).toHaveBeenCalledWith({ reservationId: 'reservation', uncertain: true })
  })

  it('sends the selected frames to the fallback and records token usage', async () => {
    vi.stubEnv('REEL_OCR_ENABLED', 'true')
    const transport = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: '{"text":"Testbild"}' } }],
      usage: { prompt_tokens: 3010, completion_tokens: 11 },
    })))
    const buffer = Buffer.from('example-frame')
    const result = await analyzeReelFrames([{ buffer, approxMs: 0 }], transport)
    expect(result.onScreenText).toBe('Testbild')
    const body = JSON.parse(String(transport.mock.calls[0][1]?.body))
    expect(body.messages[0].content).toContainEqual({
      type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + buffer.toString('base64'), detail: 'low' },
    })
    expect(settleReservation).toHaveBeenCalledWith(expect.objectContaining({ inputTokens: 3010, outputTokens: 11 }))
  })

  it('keeps an unavailable budget database from triggering a second provider call', async () => {
    vi.stubEnv('DEEPINFRA_ENABLED', 'true')
    vi.stubEnv('DEEPINFRA_API_KEY', 'unit-key')
    vi.mocked(reserveBudget).mockRejectedValueOnce(new Error('database unavailable'))
    const transport = vi.fn()
    await expect(translateTranscriptToGerman('Test', transport)).rejects.toThrow('database unavailable')
    expect(transport).not.toHaveBeenCalled()
  })

  it('rejects empty transcripts', async () => {
    await expect(translateTranscriptToGerman('   ')).rejects.toMatchObject({ status: 422 })
  })
})
