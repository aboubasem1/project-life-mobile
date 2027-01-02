import { createHash } from 'node:crypto'
import { createCapture } from '../projectdashboardv1/src/lib/lifeos/domain.js'
import { normalizeLifeOsState } from '../projectdashboardv1/src/lib/lifeos/store.js'
import type { Capture } from '../projectdashboardv1/src/lib/lifeos/types.js'
import { databaseConfigured, databaseQuery } from './database.js'
import { createObjectKey, putStoredObject } from './object-storage.js'
import { getRoom, saveRoom } from './sync-store.js'

export const MAX_PHOTO_BYTES = 6 * 1024 * 1024
const SOURCE = 'Teilen'
const DUPLICATE = 'Liegt schon im Eingang'

/** The type comes from the content, never from a header the sender chose. */
export function photoType(bytes: Buffer): { contentType: string; extension: string } | null {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return { contentType: 'image/jpeg', extension: 'jpg' }
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { contentType: 'image/png', extension: 'png' }
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return { contentType: 'image/webp', extension: 'webp' }
  return null
}

/** Adds the capture unless the same one is still open. Call it inside writeInOrder. */
async function addOnce(roomId: string, same: (capture: Capture) => boolean, make: () => Promise<Capture>): Promise<boolean> {
  const before = await getRoom(roomId)
  if (!before) throw new Error('Room not found')
  const open = (capture: Capture) => (capture.status === 'inbox' || capture.status === 'classified') && same(capture)
  if (normalizeLifeOsState(before.snapshot?.lifeOs).captures.some(open)) return false
  const capture = await make()
  // Read again: storing a photo takes a moment, and the phone may have synced meanwhile.
  const room = await getRoom(roomId)
  if (!room) throw new Error('Room not found')
  const lifeOs = normalizeLifeOsState(room.snapshot?.lifeOs)
  lifeOs.captures = [capture, ...lifeOs.captures]
  const updatedAt = new Date().toISOString()
  room.snapshot = { ...room.snapshot, entries: room.snapshot?.entries ?? [], revision: (room.snapshot?.revision ?? 0) + 1, updatedAt, lifeOs }
  room.updatedAt = updatedAt
  await saveRoom(room)
  return true
}

export async function shareText(roomId: string, text: string): Promise<string> {
  const added = await addOnce(roomId, capture => capture.raw === text, async () => createCapture({ raw: text, source: SOURCE }))
  return added ? 'Im Eingang gespeichert' : DUPLICATE
}

/** Same photo, same id: a repeat never stores a second file. */
function photoId(roomId: string, bytes: Buffer): string {
  const hex = createHash('sha256').update(roomId).update(bytes).digest('hex')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20, 32)].join('-')
}

async function storePhoto(roomId: string, objectId: string, bytes: Buffer, fileName: string, contentType: string): Promise<string> {
  if (databaseConfigured()) {
    const known = await databaseQuery<{ storage_key: string }>(
      `SELECT storage_key FROM lifeos_objects WHERE id = $1 AND room_id = $2 AND status = 'ready'`, [objectId, roomId])
    if (known.rows[0]) return known.rows[0].storage_key
  }
  const storageKey = createObjectKey('captures', roomId)
  await putStoredObject({ storageKey, contentType, body: bytes, contentLength: bytes.length })
  if (databaseConfigured()) {
    await databaseQuery(`
      INSERT INTO lifeos_objects (
        id, room_id, category, storage_key, original_name, content_type, size_bytes, status, uploaded_at
      ) VALUES ($1, $2, 'captures', $3, $4, $5, $6, 'ready', now())
    `, [objectId, roomId, storageKey, fileName, contentType, bytes.length])
  }
  return storageKey
}

export async function sharePhoto(roomId: string, bytes: Buffer, type: { contentType: string; extension: string }): Promise<string> {
  const now = new Date()
  const fileName = `foto-${now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })}.${type.extension}`
  const taken = now.toLocaleString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  const objectId = photoId(roomId, bytes)
  const added = await addOnce(roomId, capture => capture.fileObjectId === objectId, async () => createCapture({
    raw: `Foto vom ${taken}`, source: SOURCE, fileName, fileKind: 'file', fileObjectId: objectId,
    fileStorageKey: await storePhoto(roomId, objectId, bytes, fileName, type.contentType),
    fileContentType: type.contentType, fileSize: bytes.length,
  }))
  return added ? 'Foto im Eingang gespeichert' : DUPLICATE
}
