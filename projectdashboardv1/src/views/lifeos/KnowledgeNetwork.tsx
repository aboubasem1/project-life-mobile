import { useEffect, useRef } from 'react'
import { buildNetwork, type NetworkInput, type NetworkNode } from '../../lib/lifeos/network'
import { mountNetwork } from './networkCanvas'
import './knowledgeNetwork.css'

export function KnowledgeNetwork({ items, projects, goals, decisions, relations, onOpen }:
  NetworkInput & { onOpen: (node: NetworkNode) => void }) {
  const root = useRef<HTMLDivElement>(null)
  const open = useRef(onOpen)
  useEffect(() => { open.current = onOpen }, [onOpen])
  useEffect(() => {
    if (!root.current) return
    const graph = buildNetwork({ items, projects, goals, decisions, relations })
    return mountNetwork(root.current, graph, node => open.current(node))
  }, [items, projects, goals, decisions, relations])
  return <div ref={root} className="knowledge-network" role="region" aria-label="Wissensnetz" />
}
