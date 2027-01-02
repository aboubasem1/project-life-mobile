import { useEffect, useState, type FormEvent } from 'react'
import {
  approveAgent, createAgentKey, denyAgent, findAgentRequest, importMemories, loadAgents, removeAgent, splitMemories, updateAgent, setAgentDelegation, setAgentSharing, removeSwarmNote,
  type Agent, type AgentRights, type AgentState,
} from '../../lib/agents'
import { loadSyncCredentials } from '../../lib/deviceSync'
import { SwitchRow } from '../../components/IosControls'
import { LIFE_AREAS } from '../../lib/lifeos'

const NOTE_KINDS = { started: 'Begonnen', done: 'Fertig', learned: 'Gelernt', blocked: 'Blockiert' }
const START_RIGHTS: AgentRights = { canPropose: true, allowPrivate: false, areas: null }

function codeFromHash(): string {
  return new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('code') ?? ''
}

function Rights({ value, onChange, disabled }: { value: AgentRights; onChange: (next: AgentRights) => void; disabled?: boolean }) {
  const active = value.areas ?? LIFE_AREAS.map(area => area.key)
  return (
    <>
      <label className="lifeos-check-row">
        <input type="checkbox" checked={value.canPropose} disabled={disabled} onChange={event => onChange({ ...value, canPropose: event.target.checked })} />
        <span>Darf Wissen vorschlagen</span>
      </label>
      <label className="lifeos-check-row">
        <input type="checkbox" checked={value.allowPrivate} disabled={disabled} onChange={event => onChange({ ...value, allowPrivate: event.target.checked })} />
        <span>Darf auch private Einträge lesen</span>
      </label>
      <div className="lifeos-chip-row" role="group" aria-label="Lesbare Bereiche">
        {LIFE_AREAS.map(area => (
          <button key={area.key} type="button" disabled={disabled} aria-pressed={active.includes(area.key)}
            className={active.includes(area.key) ? 'choice-button is-active' : 'choice-button'}
            onClick={() => {
              const next = active.includes(area.key) ? active.filter(key => key !== area.key) : [...active, area.key]
              if (next.length) onChange({ ...value, areas: next.length === LIFE_AREAS.length ? null : next })
            }}>
            {area.name}
          </button>
        ))}
      </div>
    </>
  )
}

/** Connects outside agents to the LifeOS memory and shows what each may do. */
export function AgentAccess() {
  const paired = Boolean(loadSyncCredentials())
  const [state, setState] = useState<AgentState | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState(codeFromHash)
  const [request, setRequest] = useState<AgentState['request']>()
  const [rights, setRights] = useState(START_RIGHTS)
  const [keyName, setKeyName] = useState('')
  const [key, setKey] = useState('')
  const [origin, setOrigin] = useState('ChatGPT')
  const [memories, setMemories] = useState('')
  const [confirmRemove, setConfirmRemove] = useState('')
  const endpoint = `${window.location.origin}/api/mcp`
  const found = splitMemories(memories)

  useEffect(() => {
    if (!paired) return
    let active = true
    loadAgents().then(next => { if (active) setState(next) }).catch((reason: Error) => { if (active) setError(reason.message) })
    return () => { active = false }
  }, [paired])

  const run = async (action: () => Promise<AgentState>, done?: (next: AgentState) => void) => {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const next = await action()
      setState(next)
      done?.(next)
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const copy = (value: string, done: string) => {
    navigator.clipboard.writeText(value).then(() => setMessage(done), () => setMessage('Bitte den Text manuell kopieren.'))
  }
  const check = (event: FormEvent) => {
    event.preventDefault()
    void run(() => findAgentRequest(code), next => { setRequest(next.request); setRights(START_RIGHTS) })
  }
  const closeRequest = (text: string) => { setRequest(undefined); setCode(''); setMessage(text) }

  return (
    <section className="card agent-access">
      <span className="eyebrow">Gemeinsames Gedächtnis</span>
      <h3>Agenten</h3>
      {!paired ? (
        <p className="field-hint">Agenten lesen dein Wissen auf dem LifeOS-Server. Koppele dieses Gerät zuerst unter Einstellungen → Geräte.</p>
      ) : (
        <>
          <p className="field-hint">Claude, ChatGPT und eigene Agenten können dein Wissen durchsuchen und Neues vorschlagen. Private Einträge bleiben gesperrt, bis du sie freigibst. Was ein Agent liest, geht an seinen Anbieter.</p>
          <p role="status" className="field-hint">{message}</p>
          {error && <p className="lifeos-error" role="alert">{error}</p>}

          {request ? (
            <div className="agent-item">
              <strong>„{request.name}“ möchte sich verbinden</strong>
              <p className="field-hint">
                Rückleitung an: {request.host}. Stimme nur zu, wenn du die Verbindung gerade selbst gestartet hast.
              </p>
              <Rights value={rights} onChange={setRights} disabled={busy} />
              <div className="lifeos-actions">
                <button type="button" className="secondary-button" disabled={busy}
                  onClick={() => void run(() => denyAgent(code), () => closeRequest('Abgelehnt.'))}>Ablehnen</button>
                <button type="button" className="primary-button" disabled={busy}
                  onClick={() => void run(() => approveAgent(code, rights), () => closeRequest('Zugelassen. Geh jetzt zurück zur Anmeldeseite.'))}>Zulassen</button>
              </div>
            </div>
          ) : (
            <form className="agent-item" onSubmit={check}>
              <strong>Claude oder ChatGPT verbinden</strong>
              <p className="field-hint">Trage diese Adresse dort als eigenen Connector ein. Danach erscheint ein Code, den du hier eingibst.</p>
              <code className="agent-access__code">{endpoint}</code>
              <button type="button" className="secondary-button" onClick={() => copy(endpoint, 'Adresse kopiert.')}>Adresse kopieren</button>
              <label className="text-field"><span>Code</span>
                <input value={code} onChange={event => setCode(event.target.value)} placeholder="ABCD-EFGH" autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={12} />
              </label>
              <button type="submit" className="primary-button" disabled={busy || code.replace(/[^a-z0-9]/gi, '').length !== 8}>Code prüfen</button>
            </form>
          )}

          {state?.agents.map(agent => (
            <AgentRow key={agent.id} agent={agent} busy={busy} confirming={confirmRemove === agent.id}
              onDelegate={enabled => void run(() => setAgentDelegation(agent.id, enabled))}
              onShare={enabled => void run(() => setAgentSharing(agent.id, enabled))}
              onRights={next => void run(() => updateAgent(agent.id, next))}
              onAskRemove={ask => setConfirmRemove(ask ? agent.id : '')}
              onRemove={() => void run(() => removeAgent(agent.id), () => { setConfirmRemove(''); setMessage(`${agent.name} ist getrennt.`) })} />
          ))}

          {Boolean(state?.notes?.length || state?.agents.some(agent => agent.canShare)) && (
            <details className="agent-item">
              <summary>Schwarmwissen · {state?.notes?.length === 1 ? '1 Notiz' : `${state?.notes?.length ?? 0} Notizen`}</summary>
              <p className="field-hint">Was deine Agenten sich gegenseitig mitteilen. Ungeprüft, kein bestätigtes Wissen. Notizen verschwinden nach 90 Tagen.</p>
              {state?.notes?.map(note => (
                <div key={note.id} className="agent-item">
                  <strong>{NOTE_KINDS[note.kind]} · {note.project}{note.task && `: ${note.task}`}</strong>
                  <p className="agent-item__text">{note.text}</p>
                  <p className="field-hint">{note.agent}, {new Date(note.createdAt).toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
                  <button type="button" className="secondary-button" disabled={busy} aria-label={`Notiz zu ${note.project} löschen`}
                    onClick={() => void run(() => removeSwarmNote(note.id))}>Löschen</button>
                </div>
              ))}
            </details>
          )}

          <details className="agent-item">
            <summary>Eigenen Agenten mit Schlüssel verbinden</summary>
            <p className="field-hint">Für Programme ohne Anmeldefenster, zum Beispiel Hermes. Der Schlüssel gilt, bis du den Agenten trennst.</p>
            <label className="text-field"><span>Name</span>
              <input value={keyName} maxLength={60} onChange={event => setKeyName(event.target.value)} placeholder="Hermes" />
            </label>
            <button type="button" className="secondary-button" disabled={busy || !keyName.trim()}
              onClick={() => void run(() => createAgentKey(keyName, START_RIGHTS), next => { setKey(next.key ?? ''); setKeyName('') })}>Schlüssel erstellen</button>
            {key && (
              <>
                <p className="field-hint">Nur jetzt sichtbar. Als Header „Authorization“ eintragen:</p>
                <code className="agent-access__code">Bearer {key}</code>
                <div className="lifeos-actions">
                  <button type="button" className="secondary-button" onClick={() => copy(`Bearer ${key}`, 'Schlüssel kopiert.')}>Kopieren</button>
                  <button type="button" className="secondary-button" onClick={() => setKey('')}>Ausblenden</button>
                </div>
              </>
            )}
          </details>

          <details className="agent-item">
            <summary>Vorhandene Erinnerungen übernehmen</summary>
            <p className="field-hint">Kopiere die gespeicherten Erinnerungen aus ChatGPT oder Claude hierher. Jede Zeile oder jeder Absatz wird ein Vorschlag im Eingang.</p>
            <label className="text-field"><span>Herkunft</span>
              <input value={origin} maxLength={60} onChange={event => setOrigin(event.target.value)} />
            </label>
            <label className="text-field"><span>Text</span>
              <textarea rows={6} value={memories} onChange={event => setMemories(event.target.value)} />
            </label>
            <button type="button" className="secondary-button" disabled={busy || !found.length || found.length > 200}
              onClick={() => void run(() => importMemories(origin, found), next => {
                setMemories('')
                setMessage(`${next.added ?? 0} neue Vorschläge liegen im Eingang.`)
              })}>
              {found.length > 200 ? `${found.length} sind zu viele, höchstens 200` : found.length === 1 ? '1 Vorschlag anlegen' : `${found.length} Vorschläge anlegen`}
            </button>
          </details>
        </>
      )}
    </section>
  )
}

function AgentRow({ agent, busy, confirming, onDelegate, onShare, onRights, onAskRemove, onRemove }: {
  agent: Agent; busy: boolean; confirming: boolean
  onDelegate: (enabled: boolean) => void
  onShare: (enabled: boolean) => void
  onRights: (next: AgentRights) => void; onAskRemove: (ask: boolean) => void; onRemove: () => void
}) {
  return (
    <details className="agent-item">
      <summary>{agent.name} · {agent.lastUsedAt
        ? `zuletzt ${new Date(agent.lastUsedAt).toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
        : 'noch nicht genutzt'}</summary>
      <Rights value={agent} onChange={onRights} disabled={busy} />
      <div className="ios-group">
        <SwitchRow label="Schwarmwissen" checked={agent.canShare === true} disabled={busy} onChange={onShare}
          hint={agent.allowPrivate || !agent.canPropose
            ? 'Liest mit, was andere Agenten gerade tun. Schreiben geht nur mit „Darf Wissen vorschlagen“ und ohne private Einträge.'
            : 'Liest und schreibt ohne Rückfrage Notizen, die alle Agenten mit dieser Freigabe sehen.'} />
      </div>
      {typeof agent.canDelegate === 'boolean' && <div className="ios-group">
        <SwitchRow label="Aufträge delegieren" checked={agent.canDelegate} disabled={busy} onChange={onDelegate}
          hint="Darf Aufträge starten und den gemeinsamen Verlauf lesen. OpenCode veröffentlicht Auftrag und Ergebnis auf GitHub. Agenten können Kontingent verbrauchen." />
      </div>}
      <div className="lifeos-actions">
        {confirming ? (
          <>
            <button type="button" className="secondary-button" onClick={() => onAskRemove(false)}>Abbrechen</button>
            <button type="button" className="secondary-button" disabled={busy} onClick={onRemove}>Zugang sofort beenden</button>
          </>
        ) : <button type="button" className="secondary-button" onClick={() => onAskRemove(true)}>Trennen</button>}
      </div>
    </details>
  )
}
