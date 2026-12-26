import { afterEach, describe, expect, it, vi } from 'vitest'
import { askPrivateVenice, localPrivateAnswer } from './jo-private'

vi.mock('./deviceSync', () => ({ loadSyncCredentials: () => ({ roomId: 'room', deviceToken: 'test-token' }) }))
afterEach(() => vi.unstubAllGlobals())

describe('Jo incognito', () => {
  it('searches device knowledge without fetch, including private entries', () => {
    const request = vi.fn()
    vi.stubGlobal('fetch', request)
    const result = localPrivateAnswer([{ id: 'a', title: 'CoolPod', summary: 'Kühlzeit messen', privacy: 'private' }], 'CoolPod Kühlzeit')
    expect(result.sources).toEqual([{ id: 'a', title: 'CoolPod', snippet: 'Kühlzeit messen' }])
    expect(localPrivateAnswer([], 'CoolPod').sources).toEqual([])
    expect(request).not.toHaveBeenCalled()
  })
  it('sends only an explicit question with no context or history', async () => {
    const request = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({ answer: '4', model: 'mistral-5-nano', costEur: 0.0001 })))
    vi.stubGlobal('fetch', request)
    expect(await askPrivateVenice('2 + 2?')).toMatchObject({ answer: '4', sources: [] })
    expect(request).toHaveBeenCalledTimes(1)
    expect(request.mock.calls[0][0]).toBe('/api/jo/incognito')
    expect(JSON.parse(String(request.mock.calls[0][1].body))).toEqual({ question: '2 + 2?', consent: true })
    expect(request.mock.calls[0][1].cache).toBe('no-store')
  })
})
