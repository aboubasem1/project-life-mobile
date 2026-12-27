import { useEffect, useState } from 'react'
import { Bot, Copy, ExternalLink, KeyRound } from 'lucide-react'
import { buildDelegateCommand, OPENCODE_RULES, OPENCODE_RUNS_URL, slugifyRequestName } from '../../lib/agentControl'
import { loadAgents, type Agent, type Proposal } from '../../lib/agents'
import { loadSyncCredentials } from '../../lib/deviceSync'
import { navigateHash } from '../../lib/routing'
import { LifeOsDisclosure } from './lifeosUi'

/** Direct steering of the existing agents: OpenCode-Go briefs and the Paperclip memory access. */
export function AgentControl() {
  const paired = Boolean(loadSyncCredentials())
  const [agents, setAgents] = useState<Agent[]>([])
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [error, setError] = useState('')
  const [task, setTask] = useState('')
  const [name, setName] = useState('')
  const [strong, setStrong] = useState(false)
  const [copied, setCopied] = useState('')

  useEffect(() => {
    if (!paired) return
    let active = true
    loadAgents().then(next => {
      if (!active) return
      setAgents(next.agents)
      setProposals(next.proposals)
    }).catch((reason: Error) => { if (active) setError(reason.message) })
    return () => { active = false }
  }, [paired])

  const hermes = agents.filter(agent => /hermes|paperclip/i.test(agent.name))
  const command = buildDelegateCommand({ name, strong })
  const nameValid = /^[a-z0-9-]{8,64}$/.test(name)

  const copy = (value: string, done: string) => {
    navigator.clipboard.writeText(value).then(() => setCopied(done), () => setCopied('Bitte den Text manuell kopieren.'))
  }
  const suggestName = () => setName(slugifyRequestName(task))

  return (
    <>
      <section className="card agent-control">
        <span className="eyebrow">YO-Agentensteuerung</span>
        <h3>OpenCode-Go</h3>
        <p className="field-hint">Gibt einen kleinen Auftrag an die bestehende OpenCode-Infrastruktur weiter: Der Lauf startet über GitHub Actions, arbeitet auf einer Wegwerf-Maschine und stellt einen Branch zum Prüfen bereit. Nichts geht automatisch live.</p>
        <label className="text-field"><span>Aufgabe (Kurzbeschreibung für den Brief)</span>
          <textarea rows={4} maxLength={4000} value={task} placeholder="Zum Beispiel: Verschiebe X aus App.tsx in eine eigene Komponente."
            onChange={event => setTask(event.target.value)} onBlur={() => { if (!name.trim()) suggestName() }} />
        </label>
        <label className="text-field"><span>Kurzname für den Lauf</span>
          <input value={name} onChange={event => setName(event.target.value)} placeholder="z. B. move-x-1226" autoCapitalize="off" autoComplete="off" spellCheck={false} maxLength={64} />
        </label>
        <LifeOsDisclosure title="Modell & Ausführungsregeln">
          <label className="lifeos-check-row">
            <input type="checkbox" checked={strong} onChange={event => setStrong(event.target.checked)} />
            <span>Stärkeres Modell (mehr Venice-Kosten)</span>
          </label>
          <ul className="agent-control__rules">{OPENCODE_RULES.map(rule => <li key={rule}>{rule}</li>)}</ul>
        </LifeOsDisclosure>
        <div className="lifeos-actions">
          <button type="button" className="secondary-button" disabled={!task.trim()} onClick={suggestName}>Namen vorschlagen</button>
          <button type="button" className="primary-button" disabled={!nameValid || !task.trim()}
            onClick={() => copy(`${command}\n\n${task.trim()}`, 'Befehl kopiert. Lege ihn als brief.txt neben den Befehl und führe ihn im Repository aus.')}>
            <Copy size={15} aria-hidden /> Befehl kopieren
          </button>
        </div>
        {!nameValid && name.length > 0 && <p className="field-hint">Der Name braucht 8 bis 64 Zeichen: a-z, 0-9 und Bindestriche.</p>}
        {nameValid && task.trim() && <pre className="agent-control__code">{command}</pre>}
        {copied && <p role="status" className="field-hint">{copied}</p>}
        <a className="secondary-button" href={OPENCODE_RUNS_URL} target="_blank" rel="noopener noreferrer">
          <ExternalLink size={15} aria-hidden /> Läufe auf GitHub ansehen
        </a>
      </section>

      <section className="card agent-control">
        <span className="eyebrow">Gemeinsames Gedächtnis</span>
        <h3>Paperclip · Hermes</h3>
        <p className="field-hint">Hermes läuft in Paperclip mit eigenem Schlüssel und darf Wissen vorschlagen. Vorschläge landen im Eingang, nichts wird ohne deine Entscheidung übernommen.</p>
        {!paired ? (
          <p className="field-hint">Koppele dieses Gerät zuerst unter Einstellungen → Geräte.</p>
        ) : (
          <>
            {error && <p className="lifeos-error" role="alert">{error}</p>}
            {hermes.length ? hermes.map(agent => (
              <div key={agent.id} className="lifeos-list-item">
                <strong>{agent.name}</strong>
                <span>{agent.canPropose ? 'darf vorschlagen' : 'nur lesen'} · {agent.lastUsedAt
                  ? `zuletzt ${new Date(agent.lastUsedAt).toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
                  : 'noch nicht genutzt'}</span>
              </div>
            )) : <p className="field-hint">Noch kein Hermes-Zugang. Schlüssel unter Einstellungen → Integrationen → Agenten erstellen.</p>}
            <div className="lifeos-actions">
              <button type="button" className="primary-button" onClick={() => navigateHash('inbox')}>
                <Bot size={15} aria-hidden /> {proposals.length ? `${proposals.length} Vorschläge prüfen` : 'Vorschläge im Eingang'}
              </button>
              <button type="button" className="secondary-button" onClick={() => navigateHash('integrations')}>
                <KeyRound size={15} aria-hidden /> Agenten verwalten
              </button>
            </div>
          </>
        )}
      </section>
    </>
  )
}
