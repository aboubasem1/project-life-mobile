import type { KnowledgeItem, Relation } from './types.js'
import type { GraphNodeKind, NamedEntity } from './knowledgeGraph.js'

export type NetworkInput = {
  items: Pick<KnowledgeItem, 'id' | 'title' | 'tags' | 'topics' | 'lifeArea'>[]
  relations: Pick<Relation, 'fromKind' | 'toKind' | 'fromId' | 'toId' | 'role'>[]
  projects: NamedEntity[]
  decisions: NamedEntity[]
  goals: NamedEntity[]
}

export type NetworkNode = NamedEntity & {
  kind: GraphNodeKind
  key: string
  group: string
  topics: string[]
}

export type NetworkEdge = { from: NetworkNode; to: NetworkNode; role: string }
export type Network = ReturnType<typeof buildNetwork>

// Derive a read-only graph from the current library selection. No content leaves the device.
export function buildNetwork(input: NetworkInput) {
  const available = new Map<string, NetworkNode>()
  const nodes = new Map<string, NetworkNode>()
  const labels = new Map<string, string>()
  const counts = new Map<string, number>()
  const add = (kind: GraphNodeKind, item: NamedEntity, topics: string[] = []) => {
    const key = kind + ':' + item.id
    const node: NetworkNode = { key, kind, id: item.id, title: item.title || 'Ohne Titel', topics, group: '' }
    available.set(key, node)
    if (kind === 'knowledge') nodes.set(key, node)
  }
  for (const item of input.items) {
    const topics = new Set<string>()
    for (const value of [...item.topics, ...item.tags]) {
      const label = value.trim().replace(/^#/, '').trim()
      if (!label || /^(reel|import|source|system):/i.test(label)) continue
      const topic = label.toLocaleLowerCase('de')
      if (!labels.has(topic)) labels.set(topic, label)
      topics.add(topic)
    }
    for (const topic of topics) counts.set(topic, (counts.get(topic) ?? 0) + 1)
    add('knowledge', item, [...topics])
  }
  for (const item of input.projects) add('project', item)
  for (const item of input.goals) add('goal', item)
  for (const item of input.decisions) add('decision', item)

  const edges: NetworkEdge[] = []
  const seen = new Set<string>()
  const neighbors = new Map<string, Set<NetworkNode>>()
  for (const relation of input.relations) {
    const from = available.get(relation.fromKind + ':' + relation.fromId)
    const to = available.get(relation.toKind + ':' + relation.toId)
    if (!from || !to || from === to || (from.kind !== 'knowledge' && to.kind !== 'knowledge')) continue
    const role = relation.role || 'related_to'
    const id = JSON.stringify([from.key, to.key, role])
    if (seen.has(id)) continue
    seen.add(id)
    nodes.set(from.key, from)
    nodes.set(to.key, to)
    edges.push({ from, to, role })
    for (const [a,b] of [[from,to],[to,from]]) {
      const adjacent = neighbors.get(a.key) ?? new Set<NetworkNode>()
      adjacent.add(b)
      neighbors.set(a.key, adjacent)
    }
  }

  // Prefer repeated labels. If absent, keep explicitly connected notes together.
  const groups = new Map<string, { name: string; members: NetworkNode[] }>()
  const assign = (node: NetworkNode, key: string, name: string) => {
    node.group = key
    const group = groups.get(key) ?? { name, members: [] as NetworkNode[] }
    group.members.push(node)
    groups.set(key, group)
  }
  for (const node of nodes.values()) {
    const primary = node.topics.filter(t => counts.get(t)! > 1)
      .sort((a,b) => counts.get(b)! - counts.get(a)! || a.localeCompare(b,'de'))[0]
    if (primary) assign(node, 'topic:' + primary, labels.get(primary)!)
  }
  for (const root of nodes.values()) {
    if (root.group) continue
    const queue = [root]
    const visited = new Set([root.key])
    const votes = new Map<string, number>()
    for (const node of queue) {
      for (const other of neighbors.get(node.key) ?? []) {
        if (other.group) votes.set(other.group, (votes.get(other.group) ?? 0) + 1)
        else if (!visited.has(other.key)) { visited.add(other.key); queue.push(other) }
      }
    }
    const winner = [...votes].sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0]
    const hub = queue.find(n => n.kind === 'project') ?? root
    const key = winner || (queue.length > 1 ? 'link:' + hub.key : 'single')
    const name = groups.get(key)?.name ?? (key === 'single' ? 'Einzelne Einträge' : hub.title)
    for (const node of queue) assign(node, key, name)
  }
  const ordered = [...groups].sort(([a,x],[b,y]) => Number(a === 'single') - Number(b === 'single')
    || y.members.length - x.members.length || x.name.localeCompare(y.name,'de'))
  return { nodes, edges, groups: ordered, labels, neighbors }
}
