import { useEffect, useState } from 'react'
import { acceptProposal, loadAgents, rejectProposal, type AgentState, type Proposal } from '../../lib/agents'
import { loadSyncCredentials } from '../../lib/deviceSync'
import type { LifeAreaKey } from '../../lib/lifeos'
import { LifeAreaSelect } from './lifeosUi'

/** Proposals from agents. Nothing here is knowledge before the owner confirms it. */
export function MemoryProposals() {
  const paired = Boolean(loadSyncCredentials())
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    if (!paired) return
    let active = true
    loadAgents().then(next => { if (active) setProposals(next.proposals) }).catch((reason: Error) => { if (active) setError(reason.message) })
    return () => { active = false }
  }, [paired])

  if (!paired || (!proposals.length && !error)) return null
  return (
    <section className="card" aria-label="Vorschläge von Agenten">
      <span className="eyebrow">Vorschläge von Agenten{proposals.length ? ` · ${proposals.length}` : ''}</span>
      <p className="field-hint">Erst wenn du übernimmst, wird daraus Wissen.</p>
      {error && <p className="lifeos-error" role="alert">{error}</p>}
      {proposals.map(proposal => (
        <ProposalCard key={proposal.id} proposal={proposal} onDone={next => { setProposals(next.proposals); setError('') }} onError={setError} />
      ))}
    </section>
  )
}

function ProposalCard({ proposal, onDone, onError }: { proposal: Proposal; onDone: (next: AgentState) => void; onError: (message: string) => void }) {
  const [area, setArea] = useState<LifeAreaKey | undefined>()
  const [busy, setBusy] = useState(false)
  const run = async (action: () => Promise<AgentState>) => {
    setBusy(true)
    try { onDone(await action()) } catch (reason) { onError((reason as Error).message); setBusy(false) }
  }
  return (
    <article className="agent-item">
      <strong>{proposal.title}</strong>
      {proposal.content !== proposal.title && <p className="agent-item__text">{proposal.content}</p>}
      <p className="field-hint">
        {proposal.agent} · {new Date(proposal.createdAt).toLocaleString('de-DE', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
        {proposal.source ? ` · ${proposal.source}` : ''}
      </p>
      <LifeAreaSelect value={area} onChange={setArea} />
      {!area && <p className="field-hint">Ohne Bereich gilt der Eintrag als privat. Deine Agenten finden ihn dann nicht.</p>}
      {(area === 'health' || area === 'relationships') && <p className="field-hint">Dieser Bereich gilt als privat. Deine Agenten finden den Eintrag dann nicht.</p>}
      <div className="lifeos-actions">
        <button type="button" className="secondary-button" disabled={busy} onClick={() => void run(() => rejectProposal(proposal.id))}>Verwerfen</button>
        <button type="button" className="primary-button" disabled={busy} onClick={() => void run(() => acceptProposal(proposal, area))}>Übernehmen</button>
      </div>
    </article>
  )
}
