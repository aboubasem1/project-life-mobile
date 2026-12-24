import test from 'node:test'
import assert from 'node:assert/strict'
import { monitor, problems } from './lifeos-monitor.mjs'

const good = { service: 'life-os', time: new Date().toISOString(), status: 'ok', ok: true,
  database: { status: 'ok' }, objectStorage: { status: 'ok' },
  reelProcessing: { worker: 'ok', transcription: 'configured', analysis: 'configured' } }

test('checks dependencies and stale responses independently', () => {
  assert.deepEqual(problems(good), [])
  assert.deepEqual(problems({ ...good, time: '', database: null, objectStorage: null }), ['clock-or-cache','postgres','storage'])
  assert.deepEqual(problems({ ...good, reelProcessing: {} }), ['worker','transcription','analysis'])
})
test('unreachable reports down without forwarding response or exception', async () => {
  let push
  const issues = await monitor({ KUMA_PUSH_URL: 'https://kuma.example/api/push/token' }, async url => {
    if (url.pathname === '/api/health') throw Error('private')
    push = url.searchParams
    return Response.json({ ok: true })
  })
  assert.deepEqual(issues, ['unreachable-or-invalid'])
  assert.equal(push.get('status'), 'down')
  assert.equal(push.get('msg'), 'unreachable-or-invalid')
})
test('no push by default and failed push causes error', async () => {
  assert.deepEqual(await monitor({}, async () => Response.json(good)), [])
  assert.deepEqual(await monitor({ KUMA_PUSH_URL: 'http://example.org' }, async () => Response.json(good)), ['push-failed'])
})
