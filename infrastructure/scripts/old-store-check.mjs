// Used by "old-store-check" in server-action.sh, runs inside the api container. Reads only.
// Compares the sync rooms in the old Upstash store with the LifeOS database: is anything only there?
// Prints counts only, never ids, names or content: the log is public.
import { isDeepStrictEqual } from 'node:util'
import pg from 'pg'

const { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token, SYNC_UPSTASH_BRIDGE: bridge, DATABASE_URL } = process.env
if (!url?.trim() || !token?.trim()) {
  console.log('OLD_STORE=not_configured')
  process.exit(0)
}
console.log(`COPY_ON_SYNC=${['1', 'true', 'yes', 'on'].includes(bridge?.trim().toLowerCase() ?? '') ? 'on' : 'off'}`)

const READS = ['SCAN', 'GET']
async function redis(...command) {
  if (!READS.includes(command[0])) throw new Error('not a read')
  const response = await fetch(url.trim(), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token.trim()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) throw Object.assign(new Error('http'), { reason: `http_${response.status}` })
  const body = await response.json()
  if (body.error) throw Object.assign(new Error('redis'), { reason: 'refused' })
  return body.result
}

const record = value => (value && typeof value === 'object' && !Array.isArray(value) ? value : {})
const time = value => Date.parse(value) || 0
const keyOf = item => record(item).id ?? record(item).date
const changed = item => time(record(item).updatedAt ?? record(item).createdAt)
// Cut to a fixed length on purpose, see limits.ts.
const TRIMMED = ['events', 'webhookLogs', 'insights']

const items = { ONLY_OLD_KNOWLEDGE_AND_INBOX: 0, ONLY_OLD_DAYS: 0, ONLY_OLD_OTHER: 0, NEWER_IN_OLD: 0, DELETED_OR_TRIMMED: 0 }
function compareLists(oldPart, newPart, deleted) {
  for (const [name, list] of Object.entries(record(oldPart))) {
    if (!Array.isArray(list)) continue
    const current = new Map((Array.isArray(record(newPart)[name]) ? newPart[name] : []).map(item => [keyOf(item), item]))
    for (const item of list) {
      const key = keyOf(item)
      if (key === undefined) continue
      const match = current.get(key)
      if (match) items.NEWER_IN_OLD += changed(item) > changed(match) ? 1 : 0
      else if (TRIMMED.includes(name) || time(deleted[`${name}:${key}`]) >= (changed(item) || 1)) items.DELETED_OR_TRIMMED++
      else if (name === 'knowledge' || name === 'captures') items.ONLY_OLD_KNOWLEDGE_AND_INBOX++
      else if (name === 'entries') items.ONLY_OLD_DAYS++
      else items.ONLY_OLD_OTHER++
    }
  }
}

const rooms = { total: 0, empty: 0, same: 0, dbNewer: 0, oldNewer: 0, sameTimeOtherContent: 0, onlyOldWithData: 0, unreadable: 0 }
let lastCopy = 0
const db = new pg.Client({ connectionString: DATABASE_URL })
try {
  const keys = new Set()
  let cursor = '0'
  do {
    const [next, found] = await redis('SCAN', cursor, 'MATCH', 'lifeos:sync:room:*', 'COUNT', '500')
    found.forEach(key => keys.add(key))
    cursor = String(next)
  } while (cursor !== '0')

  await db.connect()
  await db.query('SET default_transaction_read_only = on')
  for (const key of keys) {
    const raw = await redis('GET', key)
    rooms.total++
    let old
    try { old = JSON.parse(raw) } catch { /* counted below */ }
    if (!old?.roomId) { rooms.unreadable++; continue }
    lastCopy = Math.max(lastCopy, time(old.updatedAt))
    if (!old.snapshot) { rooms.empty++; continue }
    const { rows: [row] } = await db.query('SELECT snapshot, updated_at FROM lifeos_sync_rooms WHERE room_id = $1', [old.roomId])
    if (!row?.snapshot) rooms.onlyOldWithData++
    else if (isDeepStrictEqual(old.snapshot, row.snapshot)) { rooms.same++; continue }
    else {
      const difference = time(old.updatedAt) - row.updated_at.getTime()
      rooms[difference > 0 ? 'oldNewer' : difference < 0 ? 'dbNewer' : 'sameTimeOtherContent']++
    }
    const deleted = record(record(row?.snapshot?.lifeOs).deleted)
    compareLists(old.snapshot, row?.snapshot, deleted)
    compareLists(old.snapshot.lifeOs, row?.snapshot?.lifeOs, deleted)
  }
  const { rows: [{ last }] } = await db.query('SELECT max(updated_at) AS last FROM lifeos_sync_rooms WHERE snapshot IS NOT NULL')
  const day = value => (value ? new Date(value).toISOString().slice(0, 10) : 'never')
  console.log('OLD_STORE=readable')
  console.log(`OLD_ROOMS=${rooms.total} EMPTY=${rooms.empty} SAME=${rooms.same} DATABASE_NEWER=${rooms.dbNewer} OLD_NEWER=${rooms.oldNewer} SAME_TIME_OTHER_CONTENT=${rooms.sameTimeOtherContent} ONLY_OLD_WITH_DATA=${rooms.onlyOldWithData} UNREADABLE=${rooms.unreadable}`)
  console.log(Object.entries(items).map(([name, count]) => `${name}=${count}`).join(' '))
  console.log(`LAST_COPY=${day(lastCopy)} LAST_SYNC=${day(last)}`)
} catch (error) {
  // No message or address: both can name the store.
  console.log(`CHECK=failed REASON=${error.reason ?? error.cause?.code ?? error.code ?? error.name}`)
  process.exitCode = 1
} finally {
  await db.end().catch(() => {})
}
