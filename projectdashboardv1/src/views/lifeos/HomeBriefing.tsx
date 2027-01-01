import { useEffect, useState } from 'react'
import { Activity, ChevronDown, ChevronRight } from 'lucide-react'
import { loadAgents, type AgentState } from '../../lib/agents'

export type HomeProjects = {
  boards: readonly {id: string; label: string; nextAction?: string; tasks: readonly {done?: boolean}[]}[]
  onProject: (id: string) => void
  onInbox: () => void
}

function AgentActivity({ onInbox }: Pick<HomeProjects, 'onInbox'>) {
  const [snapshot, setSnapshot] = useState<Pick<AgentState, 'agents' | 'proposals'>>()
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    loadAgents().then(({agents, proposals}) => {
      if (current) setSnapshot({agents, proposals})
    }).catch((reason: Error) => { if (current) setError(reason.message) })
    return () => { current = false }
  }, [])
  if (!snapshot) return <p role="status">{error || 'Agenten werden geladen …'}</p>
  const since = new Date()
  since.setDate(since.getDate() - 1)
  since.setHours(18, 0, 0, 0)
  const recent = snapshot.proposals.filter(item => Date.parse(item.createdAt) >= since.getTime())
  return <>
    <p>{recent.length} neue Vorschläge seit gestern 18 Uhr</p>
    {recent.slice(0, 3).map(item => <p key={item.id}>{item.agent} · {item.title}</p>)}
    <button type="button" onClick={onInbox}>Eingang ({snapshot.proposals.length} offen) <ChevronRight size={16} /></button>
    <h3>Agenten · Letzter Zugriff</h3>
    {!snapshot.agents.length && <p>Keine Agenten verbunden.</p>}
    {snapshot.agents.map(agent => <p key={agent.id}>{agent.name} · {agent.lastUsedAt
      ? new Date(agent.lastUsedAt).toLocaleString('de-DE', {dateStyle:'short', timeStyle:'short'}) : 'Noch kein Zugriff'}</p>)}
  </>
}

export function HomeBriefing({boards, onProject, onInbox, ready, next}: HomeProjects & {ready: boolean; next?: string}) {
  const [open, setOpen] = useState(false)
  return <section className="home-brief">
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
      <Activity size={21} /><span>Briefing & Projekte<small>Agenten-Monitoring</small></span><ChevronDown size={18} />
    </button>
    {open && <div>
      <h3>Morning Briefing</h3>
      <p>{!ready ? 'Deine Tagespriorität erscheint nach dem Morning Gate.'
        : next ? 'Heute zuerst · ' + next : 'Keine offenen Tagesprioritäten.'}</p>
      <h3>Agenten-Monitoring</h3>
      <AgentActivity onInbox={onInbox} />
      <h3>Projekte</h3>
      {!boards.length && <p>Noch keine Projekte.</p>}
      {boards.map(board => <button key={board.id} type="button" onClick={() => onProject(board.id)}>
        <span>{board.label}<small>{board.tasks.filter(task => !task.done).length} offen{board.nextAction && ' · ' + board.nextAction}</small></span>
        <ChevronRight size={16} />
      </button>)}
    </div>}
  </section>
}
