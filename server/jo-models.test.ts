import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const budget = vi.hoisted(() => ({ order: [] as string[], reserved: [] as Array<Record<string, unknown>>, settled: [] as Array<Record<string, unknown>> }))
vi.mock('./ai-budget.ts', async original => ({
  ...await original<typeof import('./ai-budget.ts')>(),
  reserveBudget: vi.fn(async (input: Record<string, unknown>) => { budget.order.push('reserve'); budget.reserved.push(input); return { id: 'r1' } }),
  settleReservation: vi.fn(async (input: Record<string, unknown>) => { budget.settled.push(input) }),
  releaseReservation: vi.fn(async () => { budget.order.push('release') }),
}))

import { judgeLocally, askAbliteration, abliterationCeilingEur, abliterationConfigured, askFree, askPaid, assessQuestion, freeConfigured, paidCeilingEur, paidConfigured, resetFreeState } from './jo-models.ts'

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status })
const messages = [{ role: 'user' as const, content: 'Hallo' }]
const model = (id: string, patch: Record<string, unknown> = {}) => ({
  id, context_length: 64_000, architecture: { output_modalities: ['text'] },
  pricing: { prompt: '0', completion: '0' }, supported_parameters: ['max_tokens', 'temperature'], ...patch,
})

beforeEach(() => {
  resetFreeState()
  budget.order.length = 0; budget.reserved.length = 0; budget.settled.length = 0
  for (const name of ['JEV_ENABLED', 'JEV_API_KEY', 'JEV_API_URL', 'JEV_MODEL', 'JO_FREE_MODELS']) vi.stubEnv(name, '')
  vi.stubEnv('TYPESAFE_API_KEY', 'jev-key')
  vi.stubEnv('OPENROUTER_API_KEY', 'or-key')
  vi.stubEnv('OPENAI_API_KEY', 'oa-key')
})
afterEach(() => vi.unstubAllEnvs())

describe('Jev assessment', () => {
  it('sends the question and nothing else about LifeOS', async () => {
    const fetchImpl = vi.fn(async () => json({ answers: {
      difficulty: { choice: 'hard', confidence: 0.9 }, need: { choice: 'lookup', confidence: 0.9 },
    } }))
    expect(await assessQuestion('Zeig den Eintrag', fetchImpl as never)).toEqual({ available: true, difficulty: 'hard', need: 'lookup' })
    const body = JSON.parse((fetchImpl.mock.calls[0] as never as [string, RequestInit])[1].body as string)
    expect(body.state).toEqual({ question: 'Zeig den Eintrag' })
  })
  it('falls back to medium on failure and ignores an unsure lookup', async () => {
    const fallback = { available: false, difficulty: 'medium', need: 'lifeos' }
    expect(await assessQuestion('x', (async () => { throw new TypeError('down') }) as never)).toEqual(fallback)
    expect(await assessQuestion('x', (async () => json({}, 500)) as never)).toEqual(fallback)
    expect(await assessQuestion('x', (async () => json({ answers: {} })) as never)).toEqual(fallback)
    const unsure = (async () => json({ answers: { difficulty: { choice: 'simple' }, need: { choice: 'lookup', confidence: 0.3 } } })) as never
    expect((await assessQuestion('x', unsure)).need).toBe('lifeos')
  })
  it('makes no call when Jev is off', async () => {
    vi.stubEnv('JEV_ENABLED', 'false')
    const fetchImpl = vi.fn()
    expect((await assessQuestion('x', fetchImpl as never)).available).toBe(false)
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('free model', () => {
  const catalog = { data: [
    model('paid/one', { pricing: { prompt: '0.0000001', completion: '0' } }),
    model('fee/one:free', { pricing: { prompt: '0', completion: '0', request: '0.01' } }),
    model('dynamic/router', { pricing: { prompt: '-1', completion: '-1' } }),
    model('image/one:free', { pricing: { prompt: '0', completion: '0', image: '0.02' } }),
    model('tools/one:free', { supported_parameters: ['tools', 'tool_choice'] }),
    model('voice/one:free', { architecture: { output_modalities: ['text', 'audio'] } }),
    model('small/one:free', { context_length: 4_000 }),
    model('good/one:free'),
  ] }
  function provider(answer: unknown, status = 200) {
    return vi.fn(async (url: string, _init?: RequestInit) => url.includes('/models?zdr=true') ? json(catalog) : json(answer, status))
  }
  it('asks only zero-price models that do not train on data', async () => {
    const fetchImpl = provider({ model: 'good/one:free', choices: [{ message: { content: ' Antwort ' } }], usage: { cost: 0 } })
    expect(await askFree(messages, fetchImpl as never)).toEqual({ content: 'Antwort', model: 'good/one:free' })
    expect(fetchImpl.mock.calls[0][0]).toMatch(/\/models\?zdr=true$/)
    const body = JSON.parse(fetchImpl.mock.calls[1][1]!.body as string)
    expect(body.model).toBe('good/one:free')
    expect(body.provider).toEqual({ data_collection: 'deny', max_price: { prompt: 0, completion: 0, request: 0 } })
    expect(budget.reserved).toEqual([])
  })
  it('locks the route when the provider reports a cost', async () => {
    const fetchImpl = provider({ choices: [{ message: { content: 'x' } }], usage: { cost: 0.01 } })
    await expect(askFree(messages, fetchImpl as never)).rejects.toThrow(/Kosten/)
    expect(freeConfigured()).toBe(false)
  })
  it('asks a busy model last the next time', async () => {
    const asked: string[] = []
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      if (url.includes('/models?zdr=true')) return json({ data: [model('a/one:free'), model('z-ai/glm-5.3:free')] })
      asked.push(JSON.parse(init!.body as string).model)
      return asked.at(-1) === 'z-ai/glm-5.3:free' ? json({}, 429) : json({ choices: [{ message: { content: 'ok' } }] })
    }) as never
    await askFree(messages, fetchImpl)
    await askFree(messages, fetchImpl)
    expect(asked).toEqual(['z-ai/glm-5.3:free', 'a/one:free', 'a/one:free'])
  })
  it('tries the next model in the wanted order, but not after a reported cost', async () => {
    vi.stubEnv('JO_FREE_MODELS', 'b/two:free')
    const asked: string[] = []
    const run = (first: () => Response) => (async (url: string, init?: RequestInit) => {
      if (url.includes('/models?zdr=true')) return json({ data: [model('a/one:free'), model('b/two:free')] })
      asked.push(JSON.parse(init!.body as string).model)
      return asked.length === 1 ? first() : json({ choices: [{ message: { content: 'ok' } }] })
    }) as never
    expect(await askFree(messages, run(() => json({}, 429)))).toEqual({ content: 'ok', model: 'a/one:free' })
    expect(asked).toEqual(['b/two:free', 'a/one:free'])
    asked.length = 0
    resetFreeState()
    await expect(askFree(messages, run(() => json({ usage: { cost: 0.01 } })))).rejects.toThrow(/Kosten/)
    expect(asked).toEqual(['b/two:free'])
  })
  it('explains a used-up allowance and a missing model', async () => {
    await expect(askFree(messages, provider({}, 429) as never)).rejects.toThrow(/Kontingent/)
    const refused = (status: number, error: unknown) => askFree(messages, provider({ error }, status) as never)
    await expect(refused(429, { metadata: { limit_source: 'openrouter_new_account' } })).rejects.toThrow(/Kontos.*openrouter_new_account/)
    await expect(refused(402, { message: 'geheimer Text' })).rejects.toThrow(/^Kein Gratis-Modell hat geantwortet\. one: Das OpenRouter-Konto hat kein Guthaben\. \(402\)$/)
    await expect(refused(404, { message: 'No endpoints match your data policy' })).rejects.toThrow(/keinen erlaubten Anbieter.*data policy/)
    await expect(refused(401, {})).rejects.toThrow(/Schlüssel/)
    await expect(refused(200, { code: 429 })).rejects.toThrow(/überlastet/)
    resetFreeState()
    await expect(askFree(messages, (async () => json({ data: [] })) as never)).rejects.toThrow(/kein passendes/i)
  })
  it('is off without a key', () => {
    vi.stubEnv('OPENROUTER_API_KEY', '')
    expect(freeConfigured()).toBe(false)
  })
})

describe('paid model', () => {
  it('reserves before the call and settles the reported tokens', async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => {
      budget.order.push('call')
      return json({ id: 'req', model: 'gpt-6-luna-x', choices: [{ message: { content: 'Gut' } }], usage: { prompt_tokens: 1_000_000, completion_tokens: 1_000_000 } })
    })
    const result = await askPaid(messages, 'room', fetchImpl as never)
    expect(budget.order).toEqual(['reserve', 'call'])
    expect(budget.reserved[0]).toMatchObject({ roomId: 'room', step: 'jo', kind: 'interactive', provider: 'openai', model: 'gpt-6-luna' })
    expect(budget.settled[0].actualUsd).toBeCloseTo(0.6, 8)
    expect(result.content).toBe('Gut')
    expect(fetchImpl.mock.calls[0][0]).toBe('https://api.openai.com/v1/chat/completions')
  })
  it('never exceeds the shown ceiling in the reservation', async () => {
    const long = [{ role: 'user' as const, content: 'ü'.repeat(200_000) }]
    await expect(askPaid(long, 'room', vi.fn() as never)).rejects.toThrow(/lang/)
    expect(paidCeilingEur()).toBeGreaterThan(0)
    expect(paidCeilingEur()).toBeLessThan(0.02)
  })
  it('is off without a key', () => {
    vi.stubEnv('OPENAI_API_KEY', '')
    expect(paidConfigured()).toBe(false)
  })
})

describe('abliteration model', () => {
  it('reserves before the call and settles the reported tokens', async () => {
    vi.stubEnv('ABLITERATION_API_KEY', 'ab-key')
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => {
      budget.order.push('call')
      return json({ id: 'req', model: 'arlen-1', choices: [{ message: { content: 'Gut' } }], usage: { prompt_tokens: 2_000, completion_tokens: 300 } })
    })
    const result = await askAbliteration('Hallo', 'room', fetchImpl as never)
    expect(budget.order).toEqual(['reserve', 'call'])
    expect(budget.reserved[0]).toMatchObject({ roomId: 'room', step: 'jo', kind: 'interactive', provider: 'abliteration', model: 'arlen-1' })
    expect(budget.settled[0].actualUsd).toBeCloseTo(3 * 2_000 / 1_000_000 + 10 * 300 / 1_000_000, 8)
    expect(result.content).toBe('Gut')
    expect(fetchImpl.mock.calls[0][0]).toBe('https://api.abliteration.ai/v1/chat/completions')
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body)
    expect(body.messages).toEqual([{ role: 'user', content: 'Hallo' }])
    expect(body.max_tokens).toBe(1_024)
    expect(body.reasoning_effort).toBe('low')
  })

  it('stays under the shown ceiling and refuses a long question', async () => {
    vi.stubEnv('ABLITERATION_API_KEY', 'ab-key')
    await expect(askAbliteration('ü'.repeat(9_000), 'room', vi.fn() as never)).rejects.toThrow(/lang/)
    expect(abliterationCeilingEur()).toBeGreaterThan(0)
    expect(abliterationCeilingEur()).toBeLessThan(0.05)
  })

  it('is off without a key', () => {
    vi.stubEnv('ABLITERATION_API_KEY', '')
    expect(abliterationConfigured()).toBe(false)
  })
})

describe('local judgement', () => {
  it('needs no service', () => {
    expect(['Was ist ein Kompressor?', 'Wie viel Watt hat die Box?', 'Wann war das?'].map(judgeLocally)).toEqual(['simple', 'simple', 'simple'])
    expect(['Erstelle einen Plan für die Woche', 'Warum wird der Akku heiß?', 'Idee: Box mieten', 'x '.repeat(300)].map(judgeLocally)).toEqual(['hard', 'hard', 'hard', 'hard'])
    expect(['Fasse meine Notizen zusammen', 'Was ist ' + 'sehr '.repeat(20)].map(judgeLocally)).toEqual(['medium', 'medium'])
  })
})
