import { useEffect, useState } from 'react'
import { acceptProposal, confirmProposal, loadAgents, rejectProposal, type AgentState, type Proposal } from '../../lib/agents'
import { loadSyncCredentials } from '../../lib/deviceSync'
import { LIFE_AREAS, parseLifeArea, type LifeAreaKey } from '../../lib/lifeos'

/** Proposals from agents. Nothing here is knowledge before the owner confirms it. */
export function MemoryProposals({ onAcceptTasks }: { onAcceptTasks: (proposal: Proposal, showNext: boolean) => void }) {
  const paired = Boolean(loadSyncCredentials())
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [error, setError] = useState('')

  const [notice, setNotice] = useState('')
  const [pending, setPending] = useState(false)
  const [retry, setRetry] = useState(0)
  const [loading, setLoading] = useState(paired)

  useEffect(() => {
    if (!paired) return
    let active = true
    loadAgents().then(next => { if (active) setProposals(next.proposals) }).catch((reason: Error) => { if (active) setError(reason.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [paired, retry])

  if (!paired || (!proposals.length && !error && !notice && !loading)) return null
  return (
    <section className="card" aria-label="Vorschläge von Agenten">
      <span className="eyebrow">Vorschläge von Agenten{proposals.length ? ` · ${proposals.length}` : ''}</span>
      {loading && <p role="status">Lade Vorschläge …</p>}
      {notice && <p role="status">{notice}</p>}
      {error && !proposals.length && <button type="button" className="secondary-button" onClick={() => { setError(''); setLoading(true); setRetry(value => value + 1) }}>Erneut laden</button>}
      {error && <p className="lifeos-error" role="alert">{error}</p>}
      {proposals.map(proposal => proposal.steps?.length ? (
        <TasksCard key={proposal.id} proposal={proposal} busy={pending} onBusy={setPending} onAccept={onAcceptTasks}
          onDone={(next, message) => { setProposals(next.proposals); setError(''); setNotice(message) }}
          onError={setError} />
      ) : (
        <ProposalCard key={proposal.id} proposal={proposal} busy={pending} onBusy={setPending}
          onDone={(next, message) => { setProposals(next.proposals); setError(''); setNotice(message) }}
          onError={setError} />
      ))}
    </section>
  )
}

/** A small project. Only the next step shows up on Today. */
function TasksCard({ proposal, onDone, onError, busy, onBusy, onAccept }: {
  proposal: Proposal
  onDone: (next: AgentState, message: string) => void
  onError: (message: string) => void
  busy: boolean
  onBusy: (busy: boolean) => void
  onAccept: (proposal: Proposal, showNext: boolean) => void
}) {
  const [showNext, setShowNext] = useState(true)
  const [confirm, setConfirm] = useState(false)
  const steps = proposal.steps ?? []
  const run = async (discard: boolean) => {
    if (busy) return
    onBusy(true)
    try {
      if (discard) onDone(await rejectProposal(proposal.id), 'Vorschlag verworfen.')
      else {
        onAccept(proposal, showNext)
        onDone(await confirmProposal(proposal.id), showNext
          ? `„${proposal.title}“ übernommen. Der nächste Schritt steht auf „Heute“.`
          : `„${proposal.title}“ übernommen. Du findest es unter Projekte.`)
      }
    } catch (reason) {
      onError((reason as Error).message)
    } finally {
      onBusy(false)
    }
  }
  return (
    <article className="agent-item tasks-proposal">
      <p className="field-hint">{proposal.agent} · {new Date(proposal.createdAt).toLocaleDateString('de-DE')}{proposal.source ? ' · ' + proposal.source : ''}</p>
      <strong>{proposal.title}</strong>
      {proposal.content && <p>{proposal.content}</p>}
      <ol>
        {steps.map((step, index) => (
          <li key={index}>
            {step.note ? (
              <details><summary>{step.title}{step.minutes ? ` · ${step.minutes} Min.` : ''}</summary><p>{step.note}</p></details>
            ) : <span>{step.title}{step.minutes ? ` · ${step.minutes} Min.` : ''}</span>}
          </li>
        ))}
      </ol>
      <label className="tasks-proposal__next">
        <input type="checkbox" checked={showNext} disabled={busy} onChange={event => setShowNext(event.target.checked)} />
        Nächsten Schritt auf „Heute“ zeigen
      </label>
      <div className="lifeos-actions">
        {confirm ? <>
          <span>Vorschlag wirklich verwerfen?</span>
          <button type="button" className="secondary-button" disabled={busy} onClick={() => setConfirm(false)}>Zurück</button>
          <button type="button" className="secondary-button" disabled={busy} onClick={() => void run(true)}>Jetzt verwerfen</button>
        </> : <>
          <button type="button" className="primary-button" disabled={busy} onClick={() => void run(false)}>Übernehmen</button>
          <button type="button" className="secondary-button" disabled={busy} onClick={() => setConfirm(true)}>Verwerfen</button>
        </>}
      </div>
    </article>
  )
}

function ProposalCard({ proposal, onDone, onError, busy, onBusy }: {
  proposal: Proposal
  onDone: (next: AgentState, message: string) => void
  onError: (message: string) => void
  busy: boolean
  onBusy: (busy: boolean) => void
}) {
  const [area, setArea] = useState<LifeAreaKey | undefined>()
  const [topics, setTopics] = useState('')
  const [title, setTitle] = useState(proposal.title)
  const [confirm, setConfirm] = useState(false)
  const privateArea = !area || area === 'health' || area === 'relationships'
  const run = async (discard: boolean) => {
    if (busy) return
    onBusy(true)
    try {
      if (discard) onDone(await rejectProposal(proposal.id), 'Vorschlag verworfen.')
      else onDone(await acceptProposal({ ...proposal, title: title.trim() }, area, topics), 'In der Wissensbibliothek gespeichert.')
    } catch (reason) {
      onError((reason as Error).message)
    } finally {
      onBusy(false)
    }
  }
  const content = proposal.content
  return (
    <article className="agent-item" style={{ minWidth: 0, overflowWrap: 'anywhere', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10 }}>
      <p className="field-hint">{proposal.agent} · {new Date(proposal.createdAt).toLocaleDateString('de-DE')}
        {proposal.source ? ' · ' + proposal.source : ''}
      </p>
      <strong>{title.trim() || proposal.title}</strong>
      {content !== proposal.title && (content.length > 180 || content.split('\n').length > 4 ? (
        <details>
          <summary style={{ minHeight: 44, paddingBlock: 10, cursor: 'pointer' }}>Vollständigen Text lesen</summary>
          <p style={{ whiteSpace: 'pre-wrap' }}>{content}</p>
        </details>
      ) : <p style={{ whiteSpace: 'pre-wrap' }}>{content}</p>)}
      <details>
        <summary style={{ minHeight: 44, paddingBlock: 10, cursor: 'pointer' }}>Titel ändern</summary>
        <label className="text-field">Titel
          <input style={{ minHeight: 44, fontSize: 16, width: '100%', minWidth: 0 }} disabled={busy} value={title} onChange={event => setTitle(event.target.value)} />
        </label>
      </details>
      <label className="text-field">
        <span>Themen für die Wissenssuche</span>
        <input disabled={busy} placeholder="z. B. LifeOS, Kurzbefehle" value={topics}
          style={{ minHeight: 44, fontSize: 16, width: '100%', minWidth: 0 }} onChange={event => setTopics(event.target.value)} />
      </label>
      <label className="text-field">
        <span>Lebensbereich</span>
        <select disabled={busy} value={area ?? ''} style={{ minHeight: 44, fontSize: 16, width: '100%', minWidth: 0 }}
          onChange={event => setArea(parseLifeArea(event.target.value))}>
          <option value="">Ohne Bereich · privat</option>
          {LIFE_AREAS.map(entry => <option key={entry.key} value={entry.key}>{entry.name} · {entry.description.split(',')[0]}</option>)}
        </select>
      </label>
      <p className="field-hint" aria-live="polite">
        {privateArea ? 'Privat. Agenten benötigen Zugriff auf private Einträge.' : 'Agenten mit Zugriff auf diesen Bereich können den Eintrag finden.'}
      </p>
      <div className="lifeos-actions">
        {confirm ? <>
          <span>Vorschlag wirklich verwerfen?</span>
          <button type="button" className="secondary-button" disabled={busy} onClick={() => setConfirm(false)}>Zurück</button>
          <button type="button" className="secondary-button" disabled={busy} onClick={() => void run(true)}>Jetzt verwerfen</button>
        </> : <>
          <button type="button" className="primary-button" disabled={busy || !title.trim()} onClick={() => void run(false)}>Als Wissen speichern</button>
          <button type="button" className="secondary-button" disabled={busy} onClick={() => setConfirm(true)}>Verwerfen</button>
        </>}
      </div>
    </article>
  )
}
