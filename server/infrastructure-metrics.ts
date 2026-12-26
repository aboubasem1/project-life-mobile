import { readFile, stat } from 'node:fs/promises'
import { errorResponse, json, requireAdmin } from './developer-admin.js'

const SNAPSHOT = '/data/infra-metrics/snapshot.json'
const MAX_BYTES = 128 * 1024

type JsonObject = Record<string, unknown>
const object = (v: unknown): JsonObject | null => v && typeof v === 'object' && !Array.isArray(v) ? v as JsonObject : null
const number = (v: unknown, max = Number.MAX_SAFE_INTEGER): number | null => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : null

/** Copy only known fields; never return unexpected host information from a file. */
export function parseInfrastructureSnapshot(raw: unknown, now = Date.now()) {
  const data = object(raw)
  const host = object(data?.host)
  const sampledAt = typeof data?.sampledAt === 'string' ? Date.parse(data.sampledAt) : NaN
  if (data?.version !== 1 || !host || !Number.isFinite(sampledAt) || sampledAt > now + 60_000) return null
  const metrics = {
    cpuPct: number(host.cpuPct, 100), cpuCores: number(host.cpuCores, 65536),
    ramTotal: number(host.ramTotal), ramAvailable: number(host.ramAvailable),
    diskTotal: number(host.diskTotal), diskUsed: number(host.diskUsed), diskFree: number(host.diskFree),
    load1: number(host.load1), uptimeSeconds: number(host.uptimeSeconds),
  }
  if (!metrics.cpuCores || !metrics.ramTotal || metrics.ramAvailable === null || metrics.ramAvailable > metrics.ramTotal ||
      !metrics.diskTotal || metrics.diskUsed === null || metrics.diskUsed > metrics.diskTotal || metrics.diskFree === null || metrics.diskFree > metrics.diskTotal) return null
  const containers = (Array.isArray(data.containers) ? data.containers : []).slice(0, 200).flatMap(value => {
    const row = object(value)
    if (!row || typeof row.name !== 'string' || !/^[a-zA-Z0-9_.-]{1,128}$/.test(row.name)) return []
    return [{ name: row.name,
      state: typeof row.state === 'string' && ['running','exited','created','paused','restarting','dead','removing'].includes(row.state) ? row.state : 'unknown',
      health: typeof row.health === 'string' && ['healthy','unhealthy','starting'].includes(row.health) ? row.health : null,
      cpuPct: number(row.cpuPct, 100000), ramBytes: number(row.ramBytes) }]
  })
  return { sampledAt: new Date(sampledAt).toISOString(), stale: now - sampledAt > 5 * 60_000,
    host: metrics, dockerAvailable: data.dockerAvailable === true, containers }
}

export async function infrastructureMetrics(request: Request, readSnapshot = async () => {
  if ((await stat(SNAPSHOT)).size > MAX_BYTES) return null
  const bytes = await readFile(SNAPSHOT)
  return bytes.length > MAX_BYTES ? null : JSON.parse(bytes.toString('utf8')) as unknown
}): Promise<Response> {
  try {
    requireAdmin(request)
    if (request.method !== 'GET') return json({ error: 'Methode nicht erlaubt.' }, 405, { Allow: 'GET' })
    let snapshot
    try { snapshot = parseInfrastructureSnapshot(await readSnapshot()) } catch { snapshot = null }
    return snapshot ? json(snapshot) : json({ error: 'Noch kein gültiger Host-Snapshot verfügbar.' }, 503)
  } catch (error) {
    return errorResponse(error)
  }
}
