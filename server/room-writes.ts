// Serialize writes from glasses and tags per room and coalesce immediate transport retries.
const pending = new Map<string, Promise<string>>()
const recent = new Map<string, { at: number, message: string }>()
export async function writeInOrder(roomId: string, key: string | null, action: () => Promise<string>) {
  const previous = pending.get(roomId)
  const next = (async () => {
    await previous?.catch(() => undefined)
    const cached = key && recent.get(key)
    if (cached && Date.now() - cached.at < 15000) return cached.message
    const message = await action()
    if (recent.size >= 256) recent.delete(recent.keys().next().value!)
    if (key) recent.set(key, { at: Date.now(), message })
    return message
  })()
  pending.set(roomId, next)
  try { return await next } finally { if (pending.get(roomId) === next) pending.delete(roomId) }
}
