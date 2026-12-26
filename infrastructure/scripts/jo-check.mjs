// Checks Jo Chat on the running server after a deployment. Runs inside the api container:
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

async function call(method, path, body, key = token) {
  const response = await fetch(`${origin}/api/jo${path}`, {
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

  const free = await ask('Was steht im Testkonzept Lagerraum?')
  expect('shareable entry is found', free?.private === false && free.sources?.[0]?.id === 'work')
  if (free?.route === 'free') console.log(`ok     free model answers: ${free.model}`)
  else console.log(`::warning title=Jo Chat::Free model gives no answer. ${free?.notice ?? ''}`)
  const end = await call('GET', '')
  expect('nothing was paid', end.body.turns?.length === 3 && end.body.turns.every(turn => turn.costEur === 0 && turn.route !== 'paid'))
} finally {
  await db.query('DELETE FROM lifeos_sync_rooms WHERE room_id = $1', [roomId])
  await db.end()
}
if (broken.length) {
  console.error(`::error title=Jo Chat::Protection rule broken: ${broken.join(', ')}`)
  process.exitCode = 1
}
