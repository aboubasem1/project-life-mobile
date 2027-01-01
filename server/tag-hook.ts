import { createHash, timingSafeEqual } from 'node:crypto'
import { createRitualStepEvent, mergeDailyEvents, normalizeDailyEvents } from '../projectdashboardv1/src/lib/dailyEvents.js'
import { makeTagToken, parseShake, tagAction, WORKOUT_HABITS } from '../projectdashboardv1/src/lib/tagLinks.js'
import { addToInbox } from './avenkin.js'
import { applyInboundHook, todayInBerlin } from './hook-core.js'
import { writeInOrder } from './room-writes.js'
import { getRoom, saveRoom, type SyncRoom } from './sync-store.js'

const FOCUS_STEP = 'tagFocus'
/** A forgotten focus block is dropped instead of being counted as work. */
const MAX_FOCUS_MS = 4 * 3600_000
const MAX_DICTATION = 4000

const headers = { 'Cache-Control': 'no-store' }
const reply = (message: string, status = 200) =>
  Response.json(status === 200 ? { ok: true, message } : { ok: false, error: message, message }, { status, headers })

async function authenticate(token: string) {
  const match = /^tag1\.([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\.([A-Za-z0-9-]{1,40})\.[a-f0-9]{64}$/.exec(token)
  const action = match && tagAction(match[2])
  if (!match || !action) return
  const room = await getRoom(match[1])
  if (!room) return
  for (const deviceToken of room.deviceTokens) {
    const expected = await makeTagToken(room.roomId, deviceToken, action.id)
    if (timingSafeEqual(Buffer.from(token), Buffer.from(expected))) return { roomId: room.roomId, deviceToken, action }
  }
}

function todayEntry(room: SyncRoom, date: string): Record<string, unknown> {
  const entry = room.snapshot?.entries.find(item => (
    !!item && typeof item === 'object' && (item as { date?: unknown }).date === date
  ))
  return (entry ?? {}) as Record<string, unknown>
}

const positive = (value: unknown) => Math.max(0, Number(value) || 0)
const german = (value: number) => value.toLocaleString('de-DE', { maximumFractionDigits: 2 })

/** Start of the running focus block, read from the synced day log. */
function runningFocus(room: SyncRoom, now: number): number | null {
  const last = normalizeDailyEvents(room.snapshot?.dailyEvents)
    .filter(event => event.type === 'ritual_step' && event.stepId === FOCUS_STEP)
    .at(-1)
  if (last?.type !== 'ritual_step' || last.details?.running !== true) return null
  const startedAt = Date.parse(last.occurredAt)
  return now - startedAt <= MAX_FOCUS_MS ? startedAt : null
}

async function toggleFocus(room: SyncRoom, deviceToken: string, date: string): Promise<string> {
  const now = Date.now()
  const startedAt = runningFocus(room, now)
  const event = createRitualStepEvent({
    date, stepId: FOCUS_STEP, status: 'updated', source: 'focus', occurredAt: new Date(now).toISOString(),
    details: startedAt === null ? { running: true } : { running: false, minutes: Math.round((now - startedAt) / 60_000) },
  })!
  if (startedAt === null) {
    // Only the log changes, so a start never competes with edits of the day itself.
    const updatedAt = new Date(now).toISOString()
    room.snapshot = {
      ...room.snapshot,
      entries: room.snapshot?.entries ?? [],
      revision: (room.snapshot?.revision ?? 0) + 1,
      updatedAt,
      dailyEvents: mergeDailyEvents(room.snapshot?.dailyEvents, [event]),
    }
    room.updatedAt = updatedAt
    await saveRoom(room)
    return 'Fokus läuft. Zum Beenden erneut scannen.'
  }
  const minutes = Math.round((now - startedAt) / 60_000)
  const hours = positive(todayEntry(room, date).deepWorkHours) + (now - startedAt) / 3600_000
  await applyInboundHook({
    roomId: room.roomId, deviceToken, date, type: 'log', habit: 'focusDone', deepWorkHours: Math.round(hours * 100) / 100,
  }, [event])
  return `Fokus beendet: ${minutes} Min.`
}

/** Dictated text from the shortcut, sent as JSON with the field "text". */
async function dictation(request: Request): Promise<string | null> {
  try {
    const body: unknown = JSON.parse(await request.text())
    const text = body && typeof body === 'object' ? (body as { text?: unknown }).text : null
    return typeof text === 'string' && text.trim() && text.length <= MAX_DICTATION && !text.includes('\0') ? text.trim() : null
  } catch { return null }
}

/** POST /api/tags/<token>: runs the one action the link was signed for. */
export async function handleTag(request: Request, token: string): Promise<Response> {
  // Never act on GET: link previews and browsers open links by themselves.
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST' } })
  const auth = await authenticate(token)
  if (!auth) return reply('Link ungültig. Bitte in LifeOS neu kopieren.', 401)
  const { roomId, deviceToken, action } = auth
  if (action.id === 'inbox') {
    const text = await dictation(request)
    if (!text) return reply('Kein Text angekommen. Im Kurzbefehl das Feld text prüfen.', 400)
    const key = createHash('sha256').update(JSON.stringify([token, text])).digest('hex')
    return reply(await writeInOrder(roomId, key, async () => {
      await addToInbox(roomId, text, 'Kurzbefehl')
      return 'Im Eingang gespeichert'
    }))
  }
  const key = createHash('sha256').update(token).digest('hex')
  return reply(await writeInOrder(roomId, key, async () => {
    const room = await getRoom(roomId)
    if (!room) throw new Error('Room not found')
    const date = todayInBerlin()
    if (action.id === 'focus') return toggleFocus(room, deviceToken, date)
    const water = /^water-(\d+)$/.exec(action.id)
    if (water) {
      const liters = Math.round((positive(todayEntry(room, date).waterLiters) + Number(water[1]) / 1000) * 100) / 100
      await applyInboundHook({ roomId, deviceToken, date, type: 'log', waterLiters: liters })
      return `Wasser heute: ${german(liters)} l`
    }
    const shake = parseShake(action.id)
    if (shake) {
      const entry = todayEntry(room, date)
      const proteinGrams = positive(entry.proteinGrams) + shake.protein
      const calories = positive(entry.calories) + shake.calories
      await applyInboundHook({ roomId, deviceToken, date, type: 'log', habit: 'proteinShake', proteinGrams, calories })
      return `Shake gezählt. Heute: ${german(proteinGrams)} g Protein, ${german(calories)} kcal`
    }
    const entry = todayEntry(room, date)
    const open = (action.id === 'workout' ? WORKOUT_HABITS : [action.id]).filter(habit => entry[habit] !== true)
    if (!open.length) return `${action.label}: heute schon erledigt`
    await applyInboundHook({ roomId, deviceToken, date, type: 'log', habits: open })
    return `${action.label}: erledigt`
  }))
}
