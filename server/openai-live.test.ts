// Real, paid calls with invented examples. Runs only with OPENAI_LIVE_DIR, which holds speech.mp3 and frame.jpg.
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { generateKnowledgeQuiz } from './knowledge-quiz.ts'
import { analyzeReelFrames, analyzeReelTranscript, translateTranscriptToGerman, verifyClaims } from './reel-analysis.ts'
import { transcribeAudioBytes } from './transcription-core.ts'
import { createLlmProvider } from '../projectdashboardv1/src/lib/decision-engine/providers/llm.ts'

const dir = process.env.OPENAI_LIVE_DIR
/** Shows the provider's own reason when a call is refused. */
const live = (async (url: string, init: RequestInit) => {
  const response = await fetch(url, init)
  if (!response.ok) console.log('REFUSED', response.status, (await response.clone().text()).slice(0, 500))
  return response
}) as typeof fetch
const show = (name: string, value: unknown) => console.log(`LIVE ${name}: ${JSON.stringify(value).slice(0, 700)}`)

describe.skipIf(!dir).concurrent('OpenAI successor models, live', () => {
  const speech = () => readFileSync(`${dir}/speech.mp3`)
  it('transcribes speech', { timeout: 60_000 }, async () => {
    const result = await transcribeAudioBytes(speech(), 'audio/mpeg', live, { provider: 'openai' })
    show('transcription', result)
    expect(result.model).toBe('gpt-transcribe')
    expect(result.transcript).toMatch(/Wasser/i)
  })
  it('transcribes with timestamps while whisper-1 exists', { timeout: 60_000 }, async () => {
    const result = await transcribeAudioBytes(speech(), 'audio/mpeg', live, { provider: 'openai', includeSegments: true })
    show('timestamps', result)
    expect(result.transcript).toMatch(/Wasser/i)
  })
  it('reads text from a frame', { timeout: 60_000 }, async () => {
    const result = await analyzeReelFrames([{ buffer: readFileSync(`${dir}/frame.jpg`), approxMs: 0 }], live)
    show('frame', result)
    expect(result.onScreenText).toMatch(/7319/)
  })
  it('analyses and translates a transcript', { timeout: 90_000 }, async () => {
    const source = 'Drink two glasses of water before breakfast. The app AquaTimer reminds you at seven. Studies are not mentioned here.'
    const [analysis, german] = await Promise.all([analyzeReelTranscript(source, ['health', 'work'], '', live), translateTranscriptToGerman(source, live)])
    show('analysis', analysis)
    show('translation', german)
    expect(analysis.tools?.join()).toMatch(/AquaTimer/i)
    expect(analysis.summary).toBeTruthy()
    expect(german.german).toMatch(/Wasser/)
  })
  it('writes a quiz', { timeout: 90_000 }, async () => {
    const quiz = await generateKnowledgeQuiz({ title: 'Lagerraum', summary: 'Der Lagerraum hat sechs Regale.', content: 'Regal eins trägt Werkzeug. Regal zwei trägt Farbe. Der Schlüssel hängt am Eingang.' }, live)
    show('quiz', quiz.questions)
    expect(quiz.questions.length).toBeGreaterThanOrEqual(3)
  })
  it('classifies a capture within its short time limit', { timeout: 30_000 }, async () => {
    const started = Date.now()
    const decision = await createLlmProvider({ fetchImpl: live, timeoutMs: 15_000 }).decide({ item: { content: 'Milch und Brot kaufen' }, input: { source: 'text' }, context: {} } as never)
    show('capture', { ms: Date.now() - started, decision })
    expect(Date.now() - started).toBeLessThan(4_000)
  })
  it('checks a claim on the web', { timeout: 130_000 }, async () => {
    vi.stubEnv('REEL_FACTCHECK_ENABLED', 'true')
    const [result] = await verifyClaims([{ text: 'Wasser siedet auf Meereshöhe bei etwa 100 Grad Celsius.', type: 'general' }], live)
    show('claim', result)
    expect(result.note).not.toMatch(/nicht verfügbar/)
  })
})
