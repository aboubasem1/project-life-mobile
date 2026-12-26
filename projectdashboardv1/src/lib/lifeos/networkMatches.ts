import { tokensOf } from './knowledgeRank.js'
import type { KnowledgeItem } from './types.js'
import type { Network, NetworkNode } from './network.js'

export type MatchItem = Pick<KnowledgeItem, 'id' | 'title' | 'content' | 'summary' | 'updatedAt' | 'privacy'>
export type SemanticHit = { id: string; version: string; similarity: number }
export type NetworkMatch = { node: NetworkNode; reason: string }

function terms(item: MatchItem) {
  return tokensOf([item.title, item.summary.slice(0,500), item.content.slice(0,2500)].join(' '))
    .filter(term => term.length >= 4 && !/^\d+$/.test(term))
}

export function networkMatches(graph: Network, items: MatchItem[], focus: MatchItem, hits: SemanticHit[]) {
  const source = new Set(terms(focus))
  const semantic = new Map(hits.map(hit => [hit.id, hit]))
  const neighbors = graph.neighbors.get('knowledge:' + focus.id)
  const ranked: Array<NetworkMatch & { score: number }> = []
  for (const item of items) {
    const node = graph.nodes.get('knowledge:' + item.id)
    if (!node || focus.id === item.id || neighbors?.has(node)) continue
    const hit = semantic.get(item.id)
    if (focus.privacy !== 'private' && item.privacy !== 'private' && hit && hit.version === item.updatedAt
      && Number.isFinite(hit.similarity) && hit.similarity >= .72) {
      ranked.push({ node, reason:'Ähnliche Bedeutung im Textanfang', score:1 + hit.similarity })
      continue
    }
    const target = terms(item)
    const common = target.filter(t => source.has(t))
    if (common.length < 2) continue
    const score = common.length / Math.sqrt(source.size * target.length)
    if (score >= .18) ranked.push({ node, reason:'Gemeinsame Begriffe · ' + common.slice(0,3).join(', '), score })
  }
  return ranked.sort((a,b) => b.score - a.score || a.node.title.localeCompare(b.node.title,'de')).slice(0,5)
}
