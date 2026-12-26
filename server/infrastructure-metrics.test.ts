import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSessionCookie } from './developer-admin.js'
import { infrastructureMetrics, parseInfrastructureSnapshot } from './infrastructure-metrics.js'

afterEach(() => vi.unstubAllEnvs())
const data = { version: 1, sampledAt: new Date().toISOString(), host: {
  cpuPct: 20, cpuCores: 2, ramTotal: 4000, ramAvailable: 1000, diskTotal: 40000, diskUsed: 20000, diskFree: 19000, load1: .6, uptimeSeconds: 1000,
}, dockerAvailable: true, containers: [{ name: 'lifeos-api-1', state: 'running', health: 'healthy', cpuPct: 4, ramBytes: 123, secret: 'never expose' }], secret: 'never expose' }

describe('private infrastructure metrics', () => {
  it('rejects unauthenticated requests without reading the snapshot', async () => {
    const read = vi.fn(async () => data)
    const result = await infrastructureMetrics(new Request('https://lifeos.test/api/developer/infrastructure'), read)
    expect(result.status).toBe(401)
    expect(result.headers.get('cache-control')).toBe('no-store')
    expect(read).not.toHaveBeenCalled()
  })
  it('rejects a forged cookie', async () => {
    vi.stubEnv('DEV_ADMIN_SECRET', 'test-only-secret')
    const result = await infrastructureMetrics(new Request('https://lifeos.test/api/developer/infrastructure', { headers: { cookie: 'pl_dev_session=abc.def' } }), async () => data)
    expect(result.status).toBe(401)
  })
  it('returns only allowlisted metrics to an admin; does not cache', async () => {
    vi.stubEnv('DEV_ADMIN_SECRET', 'test-only-secret')
    const request = new Request('https://lifeos.test/api/developer/infrastructure', { headers: { cookie: createSessionCookie().split(';')[0] } })
    const response = await infrastructureMetrics(request, async () => data)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    const body = await response.text()
    expect(body).toContain('lifeos-api-1')
    expect(body).not.toContain('never expose')
  })
  it('marks old samples and rejects malformed samples', () => {
    expect(parseInfrastructureSnapshot(data, Date.now()+600000)?.stale).toBe(true)
    expect(parseInfrastructureSnapshot({ ...data, host: { ...data.host, ramAvailable: 9999 } })).toBe(null)
  })
})
