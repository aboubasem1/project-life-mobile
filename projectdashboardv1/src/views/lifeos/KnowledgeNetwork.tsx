import { useEffect, useMemo, useRef } from 'react'
import { loadSyncCredentials } from '../../lib/deviceSync'
import { buildNetwork, type NetworkInput, type NetworkNode } from '../../lib/lifeos/network'
import { networkMatches, type MatchItem, type SemanticHit } from '../../lib/lifeos/networkMatches'
import { mountNetwork } from './networkCanvas'
import './knowledgeNetwork.css'

type Props = Omit<NetworkInput, 'items'> & {
  items: Array<NetworkInput['items'][number] & MatchItem>
  onOpen: (node: NetworkNode) => void
  onConnect: (from: string, to: string) => void
}

async function existingEmbeddings(item: MatchItem, signal: AbortSignal): Promise<SemanticHit[]> {
  if (item.privacy === 'private' || !item.updatedAt || !navigator.onLine) return []
  const credentials = loadSyncCredentials()
  if (!credentials) return []
  const controller = new AbortController()
  const abort = () => controller.abort()
  const timeout = window.setTimeout(abort, 4000)
  signal.addEventListener('abort',abort,{ once:true })
  try {
    const response = await fetch('/api/knowledge/similar', {
      method:'POST', cache:'no-store', redirect:'error', signal:controller.signal,
      headers: { 'Content-Type':'application/json', 'X-Life-Os-Room':credentials.roomId,
        Authorization:'Bearer ' + credentials.deviceToken },
      body: JSON.stringify({ id:item.id, version:item.updatedAt }),
    })
    if (!response.ok) return []
    const result = await response.json() as { hits?: SemanticHit[] }
    return Array.isArray(result.hits) ? result.hits : []
  } catch {
    return []
  } finally {
    window.clearTimeout(timeout)
    signal.removeEventListener('abort',abort)
  }
}

export function KnowledgeNetwork({ items, projects, goals, decisions, relations, onOpen, onConnect }: Props) {
  // The app projects these reference lists into fresh arrays on every render.
  // Keep the canvas and any pending selection alive across unrelated updates.
  const referenceData = JSON.stringify({ projects, goals, decisions })
  const entities = useMemo(() => JSON.parse(referenceData) as Pick<NetworkInput, 'projects' | 'goals' | 'decisions'>, [referenceData])
  const root = useRef<HTMLDivElement>(null)
  const restore = useRef('')
  const actions = useRef({ onOpen, onConnect })
  useEffect(() => { actions.current = { onOpen, onConnect } }, [onOpen,onConnect])
  useEffect(() => {
    if (!root.current) return
    const graph = buildNetwork({ items, ...entities, relations })
    const previous = restore.current
    restore.current = ''
    return mountNetwork(root.current, graph, node => actions.current.onOpen(node), {
      async find(node, signal) {
        const item = items.find(row => row.id === node.id)
        if (!item) return []
        const hits = await existingEmbeddings(item,signal)
        return signal.aborted ? [] : networkMatches(graph,items,item,hits)
      },
      connect: (from,to) => {
        restore.current = from.key
        actions.current.onConnect(from.id,to.id)
      },
    }, previous)
  }, [items, entities, relations])
  return <div ref={root} className="knowledge-network" role="region" aria-label="Wissensnetz" />
}
