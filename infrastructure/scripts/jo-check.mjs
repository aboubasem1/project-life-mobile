// Checks Jo Chat and the agent access on the running server after a deployment. Runs inside the api container:
//   docker compose exec -T api node --input-type=module - < infrastructure/scripts/jo-check.mjs
// It uses a throwaway room with invented entries, never confirms a paid answer and deletes the room at the end.
// Exit code 1 means a protection rule is broken. An unavailable free model is only a warning.
import { randomUUID } from 'node:crypto'
import pg from 'pg'

const origin = process.env.JO_CHECK_ORIGIN || 'http://127.0.0.1:3000'
const roomId = `jo-check-${randomUUID()}`
const token = randomUUID()
const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
const broken = []

const entry = (id, title, summary, lifeArea) => ({
  id, title, summary, lifeArea, content: '', source: 'Prüfung', type: 'thought', topics: [], tags: [],
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
})
const knowledge = [
  entry('work', 'Testkonzept Lagerraum', 'Der Lagerraum hat sechs Regale.', 'work'),
  entry('health', 'Zebraprotokoll', 'Erfundener Eintrag aus dem Bereich Gesundheit.', 'health'),
]

async function call(method, path, body, key = token, base = '/api/jo') {
  const response = await fetch(`${origin}${base}${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, 'X-Life-Os-Room': roomId, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(90_000),
  })
  return { status: response.status, body: await response.json().catch(() => ({})) }
}
const ask = async question => (await call('POST', '/ask', { id: randomUUID(), question, newTopic: true })).body.turns?.at(-1)
const expect = (name, ok) => { console.log(`${ok ? 'ok    ' : 'BROKEN'} ${name}`); if (!ok) broken.push(name) }

await db.connect()
try {
  await db.query(
    'INSERT INTO lifeos_sync_rooms (room_id, device_tokens, snapshot, created_at, updated_at) VALUES ($1, $2, $3::jsonb, now(), now())',
    [roomId, [token], JSON.stringify({ revision: 1, updatedAt: '2026-01-01T00:00:00.000Z', entries: [], lifeOs: { version: 1, knowledge } })],
  )
  const start = await call('GET', '')
  expect('chat answers', start.status === 200)
  expect('free switch is on by default', start.body.freeOnly === true)
  expect('unknown device is refused', (await call('GET', '', undefined, 'wrong')).status === 403)

  const word = await ask('Welche Tabletten nehme ich morgens?')
  expect('private question stays on the server', word?.private === true && word.route === 'sources' && word.model === null)
  const hit = await ask('Was steht im Zebraprotokoll?')
  expect('private entry stays on the server', hit?.private === true && hit.route === 'sources' && hit.sources?.[0]?.id === 'health')
  const paid = await call('POST', '/paid', { id: randomUUID(), turnId: hit?.id })
  expect('paid answer is blocked while the switch is on', paid.status === 409)

  // This throwaway room is not the owner's room, so it must never reach the owner's ChatGPT plan.
  expect('ChatGPT plan is closed for other rooms', word?.route === 'sources' && start.body.subscription?.connected === false && start.body.subscription.email === null)
  const plan = await call('POST', '/subscription', { id: randomUUID(), turnId: hit?.id, allowPrivate: true })
  expect('ChatGPT plan gives no answer to other rooms', plan.status === 409)
  expect('ChatGPT sign-in needs a code', !(await call('POST', '/params', { code: 'wrong' }, 'none', '/api/chatgpt/login')).body.publicKey)
  if (!start.body.subscription?.available) console.log('::warning title=ChatGPT::The ChatGPT service does not answer.')

  const free = await ask('Was steht im Testkonzept Lagerraum?')
  expect('shareable entry is found', free?.private === false && free.sources?.[0]?.id === 'work')
  if (free?.route === 'free') console.log(`ok     free model answers: ${free.model}`)
  else console.log(`::warning title=Jo Chat::Free model gives no answer. ${free?.notice ?? ''}`)
  const end = await call('GET', '')
  expect('nothing was paid', end.body.turns?.length === 3 && end.body.turns.every(turn => turn.costEur === 0 && turn.route !== 'paid'))

  const agents = (path, body, key) => call('POST', path, body, key, '/api/agents')
  const mcp = (key, name, args) => call('POST', '', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, key, '/api/mcp')
  const made = await agents('/key', { name: 'Prüfung', canPropose: true, allowPrivate: false, areas: null })
  const key = made.body.key
  expect('agent without access is refused', (await mcp('wrong', 'memory_search', { query: 'Lagerraum' })).status === 401)
  const seen = (await mcp(key, 'memory_search', { query: 'Lagerraum' })).body.result?.content?.[0]?.text ?? ''
  expect('agent finds a shareable entry', seen.includes('"work"'))
  const hidden = (await mcp(key, 'memory_search', { query: 'Zebraprotokoll' })).body.result?.content?.[0]?.text
  const read = (await mcp(key, 'memory_read', { id: 'health' })).body.result
  expect('agent cannot see a private entry', hidden === '[]' && read?.isError === true)
  await mcp(key, 'memory_propose', { title: 'Vorschlag', content: 'Erfunden' })
  const open = (await call('GET', '', undefined, token, '/api/agents')).body.proposals
  expect('proposal waits for the owner', open?.length === 1)
  expect('agent cannot confirm its own proposal', (await agents('/decide', { id: open?.[0]?.id, decision: 'accepted' }, key)).status === 403)
  await agents('/remove', { id: made.body.agents?.[0]?.id })
  expect('removed agent is refused at once', (await mcp(key, 'memory_search', { query: 'x' })).status === 401)
} finally {
  await db.query('DELETE FROM lifeos_sync_rooms WHERE room_id = $1', [roomId])
  await db.end()
}
if (broken.length) {
  console.error(`::error title=LifeOS::Protection rule broken: ${broken.join(', ')}`)
  process.exitCode = 1
}
