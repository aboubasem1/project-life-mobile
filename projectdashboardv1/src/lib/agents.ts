import { loadSyncCredentials } from './deviceSync'
import { patchLifeOsState, type KnowledgeItem, type LifeAreaKey } from './lifeos'

export type AgentRights = { canPropose: boolean; allowPrivate: boolean; areas: LifeAreaKey[] | null }
export type Agent = AgentRights & { canDelegate?: boolean; canShare?: boolean; id: string; name: string; createdAt: string; lastUsedAt: string | null }
export type ProposalStep = { title: string; note?: string; minutes?: number }
export type Proposal = { id: string; agent: string; title: string; content: string; source: string; createdAt: string; steps?: ProposalStep[] }
export type SwarmNote = { id: string; agent: string; project: string; task: string; kind: 'started' | 'done' | 'learned' | 'blocked'; text: string; createdAt: string }
export type AgentState = {
  notes?: SwarmNote[]
  agents: Agent[]
  proposals: Proposal[]
  request?: { name: string; host: string }
  key?: string
  added?: number
}

async function call(path = '', body?: unknown): Promise<AgentState> {
  const credentials = loadSyncCredentials()
  if (!credentials) throw new Error('Dieses Gerät ist noch nicht gekoppelt.')
  let response: Response
  try {
    response = await fetch(`/api/agents${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${credentials.deviceToken}`,
        'X-Life-Os-Room': credentials.roomId,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new Error('Keine Verbindung zu LifeOS.')
  }
  const payload = await response.json().catch(() => null) as (AgentState & { error?: string }) | null
  if (!response.ok || !payload || !Array.isArray(payload.agents)) throw new Error(payload?.error || `Agenten sind gerade nicht erreichbar (${response.status}).`)
  return payload
}

export const loadAgents = () => call()
export const findAgentRequest = (code: string) => call('/request', { code })
export const approveAgent = (code: string, rights: AgentRights) => call('/approve', { code, ...rights })
export const denyAgent = (code: string) => call('/deny', { code })
export const createAgentKey = (name: string, rights: AgentRights) => call('/key', { name, ...rights })
export const updateAgent = (id: string, rights: AgentRights) => call('/update', { id, canPropose: rights.canPropose, allowPrivate: rights.allowPrivate, areas: rights.areas })
export const setAgentDelegation = (id: string, enabled: boolean) => call('/delegate', { id, enabled })
export const setAgentSharing = (id: string, enabled: boolean) => call('/share', { id, enabled })
export const removeSwarmNote = (id: string) => call('/note-remove', { id })
export const removeAgent = (id: string) => call('/remove', { id })
export const rejectProposal = (id: string) => call('/decide', { id, decision: 'rejected' })
/** The steps are already in the project when this is called. Confirming twice adds nothing, see addProposedProject. */
export const confirmProposal = (id: string) => call('/decide', { id, decision: 'accepted' })
export const importMemories = (origin: string, items: string[]) => call('/import', { origin, items })

export function proposalToKnowledge(proposal: Proposal, lifeArea: LifeAreaKey | undefined, now: string, topics = ''): KnowledgeItem {
  return {
    // The same id on every device, so confirming twice never creates a second entry.
    id: `proposal-${proposal.id}`,
    title: proposal.title,
    content: proposal.content,
    summary: proposal.content.replace(/\s+/g, ' ').slice(0, 180),
    source: [`Vorschlag von ${proposal.agent}`, proposal.source].filter(Boolean).join(' · '),
    type: 'import',
    topics: [...new Set(topics.split(',').map(topic => topic.trim()).filter(Boolean))],
    tags: ['agent'],
    lifeArea,
    evidenceStatus: 'unverified',
    createdAt: now,
    updatedAt: now,
  }
}

/** Saves locally first. If the answer to the server is lost, the proposal stays open and can be confirmed again. */
export async function acceptProposal(proposal: Proposal, lifeArea: LifeAreaKey | undefined, topics = ''): Promise<AgentState> {
  const item = proposalToKnowledge(proposal, lifeArea, new Date().toISOString(), topics)
  const saved = patchLifeOsState(current => current.knowledge.some(entry => entry.id === item.id)
    ? current
    : { ...current, knowledge: [item, ...current.knowledge] })
  if (!saved.knowledge.some(entry => entry.id === item.id)) throw new Error('Der Eintrag konnte nicht gespeichert werden.')
  return call('/decide', { id: proposal.id, decision: 'accepted' })
}

/** One memory per paragraph, or per line when the text is a simple list. */
export function splitMemories(text: string): string[] {
  const clean = text.replace(/\r\n?/g, '\n').trim()
  const parts = /\n\s*\n/.test(clean) ? clean.split(/\n\s*\n/) : clean.split('\n')
  return [...new Set(parts.map(part => part.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(part => part.length > 2))]
}
