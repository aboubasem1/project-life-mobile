import { useEffect, useState } from 'react'
import { loadAgents, type AgentState } from '../lib/agents'

export function MorningBriefing({ anchors, anchorsDone }: { anchors: string[]; anchorsDone: boolean[] }) {
  const [state, setState] = useState<AgentState | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    loadAgents().then(result => { if (active) setState(result) })
      .catch(() => { if (active) setError('Agentenstatus nicht verfügbar. Kopplung oder Verbindung prüfen.') })
    return () => { active = false }
  }, [attempt])
  const priorities = anchors.filter((text, index) => text.trim() && !anchorsDone[index]).slice(0, 5)
  const proposals = state?.proposals ?? []
  const agents = state?.agents ?? []
  const activity = agents.filter(agent => agent.lastUsedAt).sort((a, b) => Date.parse(b.lastUsedAt!) - Date.parse(a.lastUsedAt!))
  return <div className="mg-briefing">
    <section>
      <h3>Deine Prioritäten</h3>
      {priorities.length ? <ol>{priorities.map((text, index) => <li key={index}>{text}</li>)}</ol> : <p>Keine offenen Tagesprioritäten.</p>}
    </section>
    <section>
      <h3>Agentenergebnisse & Entscheidungen</h3>
      {error ? <><p role="alert">{error}</p><button className="secondary-button" type="button" onClick={() => { setError(''); setAttempt(value => value + 1) }}>Erneut versuchen</button></> :
        !state ? <p role="status">Agentenstatus wird geladen…</p> :
          proposals.length ? <><p>{proposals.length} Vorschläge warten auf Prüfung.</p><ul>{proposals.slice(0, 5).map(proposal => <li key={proposal.id}>{proposal.title} · {proposal.agent}</li>)}</ul><p>Entscheidungen bleiben im Eingang.</p></> : <p>Keine offenen Agentenvorschläge.</p>}
    </section>
    {state && <section><h3>Letzte Agentenaktivität</h3>
      {activity.length ? <ul>{activity.slice(0, 5).map(agent => <li key={agent.id}>{agent.name} · {new Date(agent.lastUsedAt!).toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</li>)}</ul> : <p>Keine Aktivität gemeldet.</p>}
      <p className="field-hint">Letzter Zugriff, kein vollständiges Laufprotokoll.</p></section>}
  </div>
}
