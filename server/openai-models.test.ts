import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { analyzeReelFrames, analyzeReelTranscript } from './reel-analysis.ts'
import { transcribeAudioBytes } from './transcription-core.ts'
import { chatParameters, openAiModel } from '../projectdashboardv1/src/lib/openaiModels.ts'

const answer = (value: unknown) => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(value) } }] }))

beforeEach(() => {
  for (const name of ['DEEPINFRA_API_KEY', 'LLM_API_KEY', 'LLM_API_URL', 'LLM_MODEL', 'REEL_OCR_MODEL', 'REEL_ANALYSIS_MODEL', 'REEL_OCR_ENABLED',
    'TRANSCRIPTION_API_KEY', 'TRANSCRIPTION_API_URL', 'TRANSCRIPTION_MODEL', 'TRANSCRIPTION_SEGMENT_MODEL', 'TRANSCRIPTION_LANGUAGE', 'TRANSCRIPTION_ENABLED', 'TRANSCRIPTION_PROVIDER']) vi.stubEnv(name, '')
  vi.stubEnv('OPENAI_API_KEY', 'key')
})
afterEach(() => vi.unstubAllEnvs())

describe('OpenAI successor models', () => {
  it('replaces retired names left in a server setting and respects others', () => {
    expect(openAiModel('gpt-6-luna', undefined, 'gpt-4o-mini')).toBe('gpt-6-luna')
    expect(openAiModel('gpt-transcribe', 'gpt-4o-mini-transcribe')).toBe('gpt-transcribe')
    expect(openAiModel('gpt-6-luna', '', 'own/model')).toBe('own/model')
    expect(openAiModel('gpt-6-luna')).toBe('gpt-6-luna')
  })
  it('sends the fields each model family accepts', () => {
    expect(chatParameters('gpt-6-luna', { temperature: 0, maxTokens: 9 })).toEqual({ model: 'gpt-6-luna', reasoning_effort: 'none', max_completion_tokens: 9 })
    expect(chatParameters('own/model', { temperature: 0, maxTokens: 9 })).toEqual({ model: 'own/model', temperature: 0, max_tokens: 9 })
  })
  it('sends the frames for text recognition and names the model that read them', async () => {
    vi.stubEnv('REEL_OCR_MODEL', 'gpt-4o-mini')
    const fetchImpl = vi.fn(async (_url: string, _init: RequestInit) => answer({ text: 'Pumpe 40 Grad' }))
    const result = await analyzeReelFrames([{ buffer: Buffer.from('bild'), approxMs: 0 }], fetchImpl as never)
    expect(result).toMatchObject({ status: 'done', onScreenText: 'Pumpe 40 Grad', provider: 'openai', model: 'gpt-6-luna' })
    expect(fetchImpl.mock.calls[0][1].body).toContain(`data:image/jpeg;base64,${Buffer.from('bild').toString('base64')}`)
  })
  it('still sends the transcript for the analysis', async () => {
    const fetchImpl = vi.fn(async (_url: string, _init: RequestInit) => answer({ title: 'T' }))
    expect((await analyzeReelTranscript('Mein Transkript', [], '', fetchImpl as never)).analysisModel).toBe('gpt-6-luna')
    expect(fetchImpl.mock.calls[0][1].body).toContain('Mein Transkript')
  })
  it('keeps the words when the timestamp model is gone', async () => {
    vi.stubEnv('TRANSCRIPTION_LANGUAGE', 'de')
    const forms: FormData[] = []
    const result = await transcribeAudioBytes(Buffer.alloc(64), 'audio/mpeg', (async (_url: string, init: RequestInit) => {
      forms.push(init.body as FormData)
      return forms.length === 1
        ? new Response(JSON.stringify({ error: { code: 'model_not_found' } }), { status: 404 })
        : new Response(JSON.stringify({ text: 'Hallo' }))
    }) as never, { includeSegments: true })
    expect(result).toMatchObject({ transcript: 'Hallo', model: 'gpt-transcribe' })
    expect(result.segments).toBeUndefined()
    expect(forms.map(form => [form.get('model'), form.get('language'), form.get('languages[]')])).toEqual([['whisper-1', 'de', null], ['gpt-transcribe', null, 'de']])
  })
  it('does not hide other transcription failures', async () => {
    const fetchImpl = vi.fn(async () => new Response('bad audio', { status: 400 }))
    await expect(transcribeAudioBytes(Buffer.alloc(64), 'audio/mpeg', fetchImpl as never, { includeSegments: true })).rejects.toThrow(/fehlgeschlagen/)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })
})
