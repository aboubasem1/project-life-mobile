import { describe, expect, it } from 'vitest'
import { summarizeAutomation } from './automationOverview'
import type { ConnectorInstance, WebhookLog } from './types'

const now = Date.parse('2026-12-31T12:00:00Z')
const connector = (status: ConnectorInstance['status']): ConnectorInstance => ({
  id: status, connectorId: 'n8n', status, configuration: {}, createdAt: '', updatedAt: '',
})
const log = (id: string, status: number, createdAt: string): WebhookLog => ({
  id, status, createdAt, direction: 'inbound', connectorId: 'n8n', message: 'not rendered',
})

describe('automation overview', () => {
  it('does not imply success when no data exists', () => {
    expect(summarizeAutomation([], [], now)).toMatchObject({ connected: 0, connectorErrors: 0, latestEventAt: null, recentEvents: 0 })
  })
  it('separates configured connector state from observed webhook activity', () => {
    expect(summarizeAutomation([connector('connected'), connector('error'), connector('disconnected')], [], now))
      .toMatchObject({ connected: 1, connectorErrors: 1, configured: 3, recentEvents: 0 })
  })
  it('counts only valid non-future events within 24 hours, with distinct status categories', () => {
    const logs = [
      log('old', 500, '2026-12-29T12:00:00Z'),
      log('future', 500, '2027-01-01T12:00:00Z'),
      log('invalid', 500, 'invalid'),
      log('ok', 204, '2026-12-31T09:00:00Z'),
      log('redirect', 302, '2026-12-31T10:00:00Z'),
      log('error', 503, '2026-12-31T11:00:00Z'),
    ]
    const result = summarizeAutomation([], logs, now)
    expect(result).toMatchObject({ recentEvents: 3, successful: 1, failures: 1, other: 1, latestEventAt: '2026-12-31T11:00:00Z' })
    expect(result.recentFailures).toEqual([{ id: 'error', connectorId: 'n8n', direction: 'inbound', status: 503, createdAt: '2026-12-31T11:00:00Z' }])
    expect(logs[0]?.id).toBe('old')
  })
  it('limits visible failures without hiding the total', () => {
    const result = summarizeAutomation([], Array.from({ length: 10 }, (_, i) => log(String(i), 400, '2026-12-31T11:00:00Z')), now)
    expect(result.failures).toBe(10)
    expect(result.recentFailures).toHaveLength(5)
  })
})
