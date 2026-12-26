import { afterEach, describe, expect, it, vi } from 'vitest'
import { LOCAL_WHISPER_MODEL, resolveTranscriptionProvider, transcriptionConfig, transcribeAudioBytes } from './transcription-core.js'

afterEach(() => vi.unstubAllEnvs())

describe('Hugging Face offline Whisper', () => {
  function local() {
    vi.stubEnv('HF_LOCAL_WHISPER_ENABLED', 'true')
    vi.stubEnv('TRANSCRIPTION_PROVIDER', 'huggingface-local')
    vi.stubEnv('TRANSCRIPTION_ENABLED', 'true')
    vi.stubEnv('TRANSCRIPTION_LANGUAGE', 'auto')
  }

  it('is opt-in and fails closed if explicitly selected but disabled', () => {
    local()
    vi.stubEnv('HF_LOCAL_WHISPER_ENABLED', 'false')
    expect(() => resolveTranscriptionProvider(transcriptionConfig())).toThrow()
  })

  it('keeps auto preference for the existing DeepInfra provider', () => {
    local()
    vi.stubEnv('TRANSCRIPTION_PROVIDER', 'auto')
    vi.stubEnv('DEEPINFRA_API_KEY', 'example')
    vi.stubEnv('DEEPINFRA_TRANSCRIPTION_ENABLED', 'true')
    expect(resolveTranscriptionProvider(transcriptionConfig())).toBe('deepinfra')
  })

  it('sends raw audio only to the fixed internal hostname and records zero API cost', async () => {
    local()
    const mock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe('http://huggingface-whisper:8765/transcribe')
      expect(init?.headers).toEqual({ 'Content-Type': 'application/octet-stream' })
      expect(init?.redirect).toBe('error')
      expect(init?.body).toEqual(new Uint8Array(64))
      return Response.json({ text: 'Hallo', language: 'de', duration: 1.5, segments: [{ start: 0, end: 1, text: 'Hallo' }] })
    }) as unknown as typeof fetch
    await expect(transcribeAudioBytes(Buffer.alloc(64), 'audio/mpeg', mock)).resolves.toMatchObject({
      provider: 'huggingface-local', model: LOCAL_WHISPER_MODEL, transcript: 'Hallo', cost: 0, durationMs: 1500,
      segments: [{ start: 0, end: 1, text: 'Hallo' }],
    })
  })

  it('never retries over the network or falls back to cloud if the local worker is busy', async () => {
    local()
    const mock = vi.fn(async () => new Response('', { status: 429 }))
    await expect(transcribeAudioBytes(Buffer.alloc(64), 'audio/mpeg', mock as unknown as typeof fetch))
      .rejects.toMatchObject({ status: 429 })
    expect(mock).toHaveBeenCalledTimes(1)
  })
})
