import { beforeEach, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { readHookMetrics } from './hook-core.js'
import { handleSyncRequest } from './sync-router.js'
import type { SyncRoom } from './sync-store.js'

let room: SyncRoom
vi.mock('./sync-store.js', async original => ({
  ...await original<typeof import('./sync-store.js')>(),
  getRoom: async (id: string) => id === room.roomId ? structuredClone(room) : null,
  saveRoom: async (next: SyncRoom) => { room = structuredClone(next) },
}))
beforeEach(() => {
  room = { roomId: randomUUID(), deviceTokens: [randomUUID()], snapshot: null,
    pairCode: null, pairCodeExpiresAt: null, createdAt: '', updatedAt: '' }
})

async function send(fields: Record<string, unknown>, deviceToken = room.deviceTokens[0]) {
  const response = await handleSyncRequest(new Request('https://example.org/api/hooks', {
    method: 'POST', body: JSON.stringify({ roomId: room.roomId, deviceToken, type: 'log', ...fields }),
  }))
  return { status: response.status, body: await response.json() as { message?: string; error?: string } }
}
const day = () => room.snapshot!.entries[0] as Record<string, unknown>

it('stores every documented metric and names it', async () => {
  const { status, body } = await send({
    weightKg: '61,7', bodyFatPercent: '14,2', steps: '8432', sleepHours: '7,5', fatGrams: 90, carbsGrams: '350', fiberGrams: 30,
  })
  expect(status).toBe(200)
  expect(body.message).toContain('61,7 kg')
  expect(body.message).toContain('8.432 Schritte')
  expect(day()).toMatchObject({
    weightKg: 61.7, bodyFatPercent: 14.2, steps: 8432, sleepDuration: '7.5h', fatGrams: 90, carbsGrams: 350, fiberGrams: 30,
  })
})

it('reports an empty value and saves nothing', async () => {
  const { status, body } = await send({ weightKg: '' })
  expect(status).toBe(400)
  expect(body.error).toContain('weightKg')
  expect(room.snapshot).toBeNull()
})

it('keeps good values next to an unreadable one', async () => {
  const { status, body } = await send({ weightKg: '61,7', bodyFatPercent: '' })
  expect(status).toBe(200)
  expect(body.message).toContain('Nicht gelesen: bodyFatPercent')
  expect(day().weightKg).toBe(61.7)
})

it('still names a wrong token first', async () => {
  expect((await send({ weightKg: '' }, randomUUID())).status).toBe(403)
})

it('still accepts a note and an energy log', async () => {
  expect((await send({ type: 'note', text: 'Idee' })).status).toBe(200)
  expect((await send({ energy: 'high' })).status).toBe(200)
})

it('reads the formats a shortcut can send', () => {
  const read = (body: Record<string, unknown>) => readHookMetrics(body).values
  expect(read({ weightKg: '60,2 kg' })).toEqual({ weightKg: 60.2 })
  expect(read({ weightKg: 0 })).toEqual({})
  expect(read({ steps: '8.432' })).toEqual({ steps: 8432 })
  expect(read({ steps: '8432,6' })).toEqual({ steps: 8433 })
  expect(read({ steps: 0 })).toEqual({ steps: 0 })
  expect(read({ bodyFatPercent: 0.142 })).toEqual({ bodyFatPercent: 14.2 })
  for (const sleep of ['7,5', '7:30', '7:30:00', 7.5, 450, 27000, '3:30\n4:00', '7.5h']) expect(read({ sleepHours: sleep })).toEqual({ sleepHours: 7.5 })
  for (const sleep of ['', '<5h', 20, 'Core']) expect(read({ sleepHours: sleep })).toEqual({})
})
