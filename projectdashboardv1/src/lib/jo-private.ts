import { documentsFromLifeOs, rankKnowledge } from './lifeos/knowledgeRank'
import { loadSyncCredentials } from './deviceSync'

export type PrivateResult = { answer: string; sources: { id: string; title: string; snippet: string }[]; model?: string; costEur?: number }

export function localPrivateAnswer(knowledge: unknown, question: string): PrivateResult {
  const docs = documentsFromLifeOs({ knowledge })
  const hits = rankKnowledge(docs, question, 5)
  const byId = new Map(docs.map(doc => [doc.id, doc]))
  const sources = hits.filter(hit => hit.score >= (hits[0]?.score ?? 0) / 2).flatMap(hit => {
    const doc = byId.get(hit.id)
    return doc ? [{ id: doc.id, title: doc.title, snippet: (doc.summary || doc.content).slice(0, 350) }] : []
  })
  return { answer: sources.length ? 'Passende lokale Fundstellen:' : 'Keine passenden lokalen Fundstellen.', sources }
}

/** Sends only the explicitly selected current question, never local knowledge or history. */
export async function askPrivateVenice(question: string): Promise<PrivateResult> {
  const credentials = loadSyncCredentials()
  if (!credentials) throw new Error('Dieses Gerät ist nicht gekoppelt.')
  const response = await fetch('/api/jo/incognito', {
    method: 'POST', cache: 'no-store',
    headers: { Authorization: 'Bearer ' + credentials.deviceToken, 'X-Life-Os-Room': credentials.roomId, 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, consent: true }),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok || !payload || typeof payload.answer !== 'string') throw new Error(payload?.error || 'Venice ist nicht verfügbar.')
  return { answer: payload.answer, model: payload.model, costEur: payload.costEur, sources: [] }
}
