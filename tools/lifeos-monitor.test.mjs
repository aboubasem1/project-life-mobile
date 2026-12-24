import test from 'node:test'
import assert from 'node:assert/strict'
import { monitor, problems } from './lifeos-monitor.mjs'

const good = { service: 'life-os', time: new Date().toISOString(), status: 'ok', ok: true,
  database: { status: 'ok' }, objectStorage: { status: 'ok' },
  reelProcessing: { worker: 'ok', transcription: 'configured', analysis: 'configured' } }

const shell = '<div id="root"></div><script type="module" src="/assets/index-x_2.js"></script><link href="/assets/index-a-b.css">'
const html = (value = shell) => new Response(value, { headers: { 'Content-Type': 'text/html' } })
function healthy(url) {
  if (url.pathname === '/') return html()
  if (url.pathname === '/api/health') return Response.json(good)
  const js = url.pathname.endsWith('.js')
  return new Response(js ? 'const x=1' : 'body{}', { status: 206,
    headers: { 'Content-Type': js ? 'text/javascript; charset=utf-8' : 'text/css' } })
}

test('checks dependencies and stale responses independently', () => {
  assert.deepEqual(problems(good), [])
  assert.deepEqual(problems({ ...good, time: '', database: null, objectStorage: null }), ['clock-or-cache','postgres','storage'])
  assert.deepEqual(problems({ ...good, reelProcessing: {} }), ['worker','transcription','analysis'])
})
test('unreachable reports down without forwarding response or exception', async () => {
  let push
  const issues = await monitor({ KUMA_PUSH_URL: 'https://kuma.example/api/push/token' }, async url => {
    if (url.pathname === '/api/health') throw Error('private')
    if (url.hostname !== 'kuma.example') return healthy(url)
    push = url.searchParams
    return Response.json({ ok: true })
  })
  assert.deepEqual(issues, ['unreachable-or-invalid'])
  assert.equal(push.get('status'), 'down')
  assert.equal(push.get('msg'), 'unreachable-or-invalid')
})
test('no push by default and failed push causes error', async () => {
  assert.deepEqual(await monitor({}, healthy), [])
  assert.deepEqual(await monitor({ KUMA_PUSH_URL: 'http://example.org' }, healthy), ['push-failed'])
})

test('does not trust an HTML fallback, blank bundle or missing asset', async () => {
  for (const bad of [html(), new Response('<html>', { headers: { 'Content-Type': 'application/javascript' } }),
    new Response('', { headers: { 'Content-Type': 'text/javascript' } }), new Response(null, { status: 404 })]) {
    const issues = await monitor({}, url => url.pathname.endsWith('.js') ? bad : healthy(url))
    assert.deepEqual(issues, ['frontend-js'])
  }
})

test('ignores off-site links and refuses missing mount point', async () => {
  const calls = []
  const issues = await monitor({}, url => {
    calls.push(url.href)
    return url.pathname === '/' ? html(shell.replaceAll('/assets/', 'https://other.invalid/assets/')) : healthy(url)
  })
  assert.deepEqual(issues, ['frontend-js', 'frontend-css'])
  assert.equal(calls.length, 2)
  assert.deepEqual(await monitor({}, url => url.pathname === '/' ? html('login') : healthy(url)), ['frontend-html'])
})

test('requests small ranges without redirects and signals CSS failure to Kuma', async () => {
  let message
  const calls = []
  const issues = await monitor({ KUMA_PUSH_URL: 'https://kuma.example/api/push/token' }, (url, opts) => {
    if (url.hostname === 'kuma.example') {
      message = url.searchParams
      return Response.json({ ok: true })
    }
    if (url.pathname.startsWith('/assets/')) calls.push([opts.headers.Range, opts.redirect])
    if (url.pathname.endsWith('.css')) throw Error('private')
    return healthy(url)
  })
  assert.deepEqual(calls, Array(2).fill(['bytes=0-127', 'error']))
  assert.deepEqual(issues, ['frontend-css'])
  assert.equal(message.get('status'), 'down')
  assert.equal(message.get('msg'), 'frontend-css')
})
