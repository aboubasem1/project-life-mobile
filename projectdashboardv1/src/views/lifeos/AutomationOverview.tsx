import { useState } from 'react'
import { summarizeAutomation } from '../../lib/lifeos/automationOverview'
import type { ConnectorInstance, WebhookLog } from '../../lib/lifeos/types'
import { LifeOsDisclosure } from './lifeosUi'

const formatTime = (value: string) => new Date(value).toLocaleString('de-DE')

export function AutomationOverview({ instances, logs }: { instances: ConnectorInstance[]; logs: WebhookLog[] }) {
  const [stamp, setStamp] = useState(() => Date.now())
  const summary = summarizeAutomation(instances, logs, stamp)
  return (
    <section className="card">
      <div className="workspace-heading">
        <h3>Automation Command Center</h3>
        <button type="button" className="secondary-button" onClick={() => setStamp(Date.now())}>Aktualisieren</button>
      </div>
      <p className="field-hint">Lokale Protokolle · keine Prüfung externer Workflow-Server</p>
      <div className="lifeos-list-item">
        <strong>{summary.connected} von {summary.configured} Verbindungen als verbunden markiert</strong>
        <span>{summary.connectorErrors} mit Fehlerstatus · keine Live-Verbindungsprüfung</span>
      </div>
      <div className="lifeos-list-item">
        <strong>{summary.recentEvents} Webhook-Ereignisse · letzte 24 Std.</strong>
        <span>{summary.recentEvents ? summary.successful + ' erfolgreich (2xx) · ' + summary.failures + ' Fehler (4xx/5xx) · ' + summary.other + ' sonstige' : 'Keine Ereignisse im vorhandenen Protokoll; Zustand unbekannt.'}</span>
      </div>
      <p className="field-hint" role="status">Berechnet: {formatTime(new Date(stamp).toISOString())}{summary.latestEventAt ? ' · letzter protokollierter Event: ' + formatTime(summary.latestEventAt) : ' · kein protokollierter Event'}</p>
      {summary.recentFailures.length > 0 && <LifeOsDisclosure title={`Letzte Fehler (${summary.recentFailures.length} von ${summary.failures})`}>
        {summary.recentFailures.map(failure => (
          <div className="lifeos-list-item" key={failure.id} style={{ overflowWrap: 'anywhere' }}>
            <strong>{failure.connectorId} · HTTP {failure.status}</strong>
            <span>{failure.direction === 'inbound' ? 'Eingehend' : 'Ausgehend'} · {formatTime(failure.createdAt)}</span>
          </div>
        ))}
      </LifeOsDisclosure>}
      <p className="field-hint">Nur vorhandene LifeOS-Ereignisse. n8n-Ausführungen, Paperclip-Aufträge und GitHub-CI werden hier nicht als live bestätigt.</p>
    </section>
  )
}
