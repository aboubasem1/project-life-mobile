import { loadSyncCredentials } from '../../lib/deviceSync'
import { accessLifetime, makeAvenkinToken } from '../../lib/avenkin'
import { useState } from 'react'
import {
  CONNECTOR_CATALOG,
  redactConfig,
  type ConnectorInstance,
  type DomainEventType,
  type OutboundWebhook,
  type WebhookLog,
} from '../../lib/lifeos'
import { Field, LifeOsDisclosure, LifeOsEmpty, LifeOsPage } from './lifeosUi'
import { AgentAccess } from './AgentAccess'
import { ChatGptAccess } from './ChatGptAccess'
import { InfrastructureCenter } from './InfrastructureCenter'

const EVENT_OPTIONS: DomainEventType[] = [
  'task.completed',
  'project.updated',
  'goal.updated',
  'decision.created',
  'decision.review_due',
  'signal.recorded',
  'knowledge.created',
  'review.completed',
  'life_area.assigned',
  'life_area.changed',
]

export function IntegrationsView({
  instances,
  outbound,
  logs,
  onConnect,
  onDisconnect,
  onConfigure,
  onAddOutbound,
  onToggleOutbound,
}: {
  instances: ConnectorInstance[]
  outbound: OutboundWebhook[]
  logs: WebhookLog[]
  onConnect: (connectorId: string, secret?: string) => void
  onDisconnect: (instanceId: string) => void
  onConfigure: (instanceId: string, configuration: Record<string, string>) => void
  onAddOutbound: (url: string, events: DomainEventType[]) => void
  onToggleOutbound: (id: string, enabled: boolean) => void
}) {
  const [secrets, setSecrets] = useState<Record<string, string>>({})
  const [section, setSection] = useState<'agents' | 'devices' | 'connectors'>('agents')
  const [outUrl, setOutUrl] = useState('')
  const [events, setEvents] = useState<DomainEventType[]>(['review.completed'])

  return (
    <LifeOsPage eyebrow="Einstellungen" title="Integrationen">
      <div className="workspace-filter" role="group" aria-label="Integrationsbereiche">
        <button type="button" aria-pressed={section === 'agents'} onClick={() => setSection('agents')}>KI &amp; Agenten</button>
        <button type="button" aria-pressed={section === 'devices'} onClick={() => setSection('devices')}>Geräte &amp; Server</button>
        <button type="button" aria-pressed={section === 'connectors'} onClick={() => setSection('connectors')}>Connectoren &amp; Webhooks</button>
      </div>
      <div className="workspace-panel" hidden={section !== 'agents'}>
        <ChatGptAccess />
        <AgentAccess />
      </div>
      <div className="workspace-panel" hidden={section !== 'devices'}>
        <AvenkinAccess />
        <InfrastructureCenter />
      </div>
      <div className="workspace-panel" hidden={section !== 'connectors'}>
      <section className="card">
        <h3>Verbindungen</h3>
        {CONNECTOR_CATALOG.map(definition => {
          const instance = instances.find(item => item.connectorId === definition.id)
          return (
            <div key={definition.id} className="lifeos-connector">
              <div>
                <strong>{definition.provider}</strong>
                <p className="field-hint">{definition.description}</p>
                <p className="field-hint">{instance?.status === 'connected' ? 'Verbunden' : instance?.status ?? 'Nicht verbunden'}{instance?.lastSyncAt ? ` · Sync ${new Date(instance.lastSyncAt).toLocaleString('de-DE')}` : ''}</p>
                <details><summary>Technische Details</summary><p className="field-hint">Auth: {definition.authentication} · {definition.capabilities.join(', ')}</p>
                {instance && <p className="field-hint">Config: {JSON.stringify(redactConfig(instance.configuration))}</p>}
                </details>
                {instance?.lastError && <p className="lifeos-error">{instance.lastError}</p>}
              </div>
              <div className="lifeos-actions">
                {definition.authentication === 'webhook' && (
                  <input
                    className="dashboard-plus-input"
                    type="password" autoComplete="off" aria-label={`Webhook-Secret für ${definition.provider}`}
                    value={secrets[definition.id] ?? ''}
                    onChange={event => setSecrets(current => ({ ...current, [definition.id]: event.target.value }))}
                    placeholder="Webhook-Secret (wird gehasht)"
                  />
                )}
                {instance?.status === 'connected' ? (
                  <button type="button" className="secondary-button" onClick={() => instance && onDisconnect(instance.id)}>Trennen</button>
                ) : (
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      onConnect(definition.id, secrets[definition.id] || undefined)
                      setSecrets(current => ({ ...current, [definition.id]: '' }))
                    }}
                  >
                    Verbinden
                  </button>
                )}
                {instance && definition.id !== 'manual' && (
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => onConfigure(instance.id, { note: 'webhook' })}
                  >
                    Speichern
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </section>

      <section className="card">
        <span className="eyebrow">Outbound</span>
        <h3>Events nach außen</h3>
        <Field label="Webhook URL">
          <input value={outUrl} onChange={event => setOutUrl(event.target.value)} placeholder="https://" />
        </Field>
        <div className="lifeos-chip-row">
          {EVENT_OPTIONS.map(item => (
            <button
              key={item}
              type="button"
              aria-pressed={events.includes(item)}
              className={events.includes(item) ? 'choice-button is-active' : 'choice-button'}
              onClick={() => setEvents(current => current.includes(item) ? current.filter(value => value !== item) : [...current, item])}
            >
              {item}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="secondary-button"
          onClick={() => {
            if (!outUrl.trim()) return
            onAddOutbound(outUrl.trim(), events)
            setOutUrl('')
          }}
        >
          Target hinzufügen
        </button>
        {outbound.length === 0 && <p className="field-hint">Noch keine Outbound-Targets.</p>}
        {outbound.map(item => (
          <label key={item.id} className="lifeos-check-row">
            <input type="checkbox" checked={item.enabled} onChange={event => onToggleOutbound(item.id, event.target.checked)} />
            <span>{item.url} · {item.events.join(', ')}</span>
          </label>
        ))}
      </section>

      <LifeOsDisclosure title={`Webhook-Protokoll (${logs.length})`}>
        {logs.length === 0 ? (
          <LifeOsEmpty title="Keine Webhook-Logs" text="Inbound-Requests erscheinen hier ohne Secrets." />
        ) : (
          [...logs].reverse().slice(0, 20).map(item => (
            <div key={item.id} className="lifeos-list-item">
              <strong>{item.direction} {item.connectorId} · {item.status}</strong>
              <span>{item.message}</span>
            </div>
          ))
        )}
      </LifeOsDisclosure>
      </div>
    </LifeOsPage>
  )
}

function AvenkinAccess() {
  const [gates, setGates] = useState(false)
  const [agenda, setAgenda] = useState(false)
  const [agent, setAgent] = useState(false)
  const [status, setStatus] = useState('')
  const [locking, setLocking] = useState(false)
  const endpoint = window.location.origin + '/api/integrations/avenkin/mcp'

  async function revoke() {
    setLocking(false)
    const credentials = loadSyncCredentials()
    if (!credentials) return setStatus('Kopple zuerst dieses Gerät über Geräte-Sync.')
    try {
      const response = await fetch('/api/integrations/avenkin/revoke', { method: 'POST',
        headers: { Authorization: 'Bearer ' + credentials.deviceToken, 'X-Life-Os-Room': credentials.roomId } })
      if (!response.ok) throw new Error()
      setStatus('Alle bisherigen Zugänge sind gesperrt. Für die Brille einen neuen Header-Wert kopieren.')
    } catch { setStatus('Sperren fehlgeschlagen. Die Zugänge gelten weiter. Bitte erneut versuchen.') }
  }

  async function copyToken() {
    const credentials = loadSyncCredentials()
    if (!credentials) return setStatus('Kopple zuerst dieses Gerät über Geräte-Sync.')
    try {
      const token = makeAvenkinToken(credentials.roomId, credentials.deviceToken, agenda, undefined, agent, gates).then(value => 'Bearer ' + value)
      // Safari requires clipboard access to start within the tap gesture.
      if (typeof ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new ClipboardItem({
          'text/plain': token.then(value => new Blob([value], { type: 'text/plain' })),
        })])
      } else {
        await navigator.clipboard.writeText(await token)
      }
      const rights = ['Speichern', agenda && 'Tagesaufgaben', gates && 'Gates', agent && 'Agenten'].filter(Boolean).join(', ')
      setStatus(`Token kopiert. Rechte: ${rights}. Gültig bis ${new Date(Date.now() + accessLifetime).toLocaleDateString('de-DE')}.`)
    } catch {
      setStatus('Kopieren fehlgeschlagen. Prüfe HTTPS und die Zwischenablage.')
    }
  }

  return (
    <section className="card" style={{ display: 'grid', gap: 12 }}>
      <strong>Ray-Ban Meta · Avenkin</strong>
      <p className="field-hint">In Avenkin als MCP-Server über HTTP eintragen. Der Token erlaubt ein Jahr lang das Speichern von Notizen und Tagesaufgaben. Geht etwas verloren, unten alle Zugänge sperren.</p>
      <code style={{ overflowWrap: 'anywhere' }}>{endpoint}</code>
      <div className="lifeos-actions">
        <button className="secondary-button" type="button" onClick={async () => {
          try {
            await navigator.clipboard.writeText(endpoint)
            setStatus('Serveradresse kopiert.')
          } catch { setStatus('Bitte die Adresse oben manuell kopieren.') }
        }}>Adresse kopieren</button>
      </div>
      <label className="field-hint">
        <input type="checkbox" checked={agenda} onChange={event => {
          setAgenda(event.target.checked)
          setStatus('')
        }} /> Offene Tagesaufgaben auch vorlesen lassen
      </label>
      <label className="lifeos-check-row">
        <input type="checkbox" checked={gates} onChange={event => {
          setGates(event.target.checked)
          setStatus('')
        }} />
        <span>Morning Gate und Abend-Gate per Sprache abhaken</span>
      </label>
      <p className="field-hint">Erlaubt auch Gesundheitsangaben, persönliche Texte, Tagesaufgaben und Tagesabschluss. Avenkin und der Modellanbieter können die Inhalte erhalten.</p>
      <LifeOsDisclosure title="Agenten per Sprache (optional)">
        <label className="lifeos-check-row">
          <input type="checkbox" checked={agent} onChange={event => {
            setAgent(event.target.checked)
            setStatus('')
          }} />
          <span>Coding-Agent beauftragen und Auftragsstatus abrufen</span>
        </label>
        <p className="field-hint">Nur bei serverseitiger Freigabe. Aufträge und Ergebnisse sind auf GitHub öffentlich und laufen über dein Claude- oder OpenCode-Go-Abo. Keine privaten Daten diktieren. Kein Merge oder Deployment per Sprache.</p>
      </LifeOsDisclosure>
      <p className="field-hint">In Avenkin unter „Authorization“ als Header-Wert einfügen. „Bearer“ ist enthalten. Danach „Discover Tools“ wählen. Bereits kopierte Tokens behalten ihre Rechte bis zum Ablauf oder bis du sie sperrst.</p>
      <div className="lifeos-actions">
        <button className="secondary-button" type="button" onClick={copyToken}>Header-Wert kopieren</button>
        <button className="secondary-button" type="button" onClick={() => locking ? void revoke() : setLocking(true)}>{locking ? 'Wirklich alle sperren' : 'Alle Zugänge sperren'}</button>
      </div>
      <p role="status" className="field-hint">{status}</p>
    </section>
  )
}
