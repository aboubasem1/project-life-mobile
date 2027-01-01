import type { ConnectorInstance, WebhookLog } from './types'

const DAY_MS = 24 * 60 * 60 * 1000

export function summarizeAutomation(instances: readonly ConnectorInstance[], logs: readonly WebhookLog[], nowMs: number) {
  const validLogs = logs
    .map(log => ({ log, time: Date.parse(log.createdAt) }))
    .filter(({ time }) => Number.isFinite(time) && time <= nowMs)
    .sort((a, b) => b.time - a.time)
  const recent = validLogs.filter(({ time }) => time >= nowMs - DAY_MS)
  const failures = recent.filter(({ log }) => log.status >= 400 && log.status <= 599)
  const successful = recent.filter(({ log }) => log.status >= 200 && log.status < 300)
  return {
    connected: instances.filter(instance => instance.status === 'connected').length,
    connectorErrors: instances.filter(instance => instance.status === 'error').length,
    configured: instances.length,
    latestEventAt: validLogs[0]?.log.createdAt ?? null,
    recentEvents: recent.length,
    successful: successful.length,
    failures: failures.length,
    other: recent.length - successful.length - failures.length,
    recentFailures: failures.slice(0, 5).map(({ log }) => ({
      id: log.id, connectorId: log.connectorId, direction: log.direction,
      status: log.status, createdAt: log.createdAt,
    })),
  }
}
