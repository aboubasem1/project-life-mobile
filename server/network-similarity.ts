import { databaseConfigured, databaseQuery } from './database.js'

import type { SyncRoom } from './sync-store.js'
import { documentsFromLifeOs } from '../projectdashboardv1/src/lib/lifeos/knowledgeRank.js'

type VectorRow = {
  id: string
  version: string
  model: string
  revision: string
  embedding: unknown
  chunk: string
  title: string
  body: string
}

// The publishing worker stores the title followed by the indexed body, in 700-character chunks.
// Only use the opening chunk. Verify it against the current document before comparing.
function currentVector(row: VectorRow) {
  const values = row.embedding
  if (!row.model || !row.revision || !row.version || !Array.isArray(values)
    || !values.length || values.length > 4096 || !values.every(Number.isFinite)) return
  const prefix = [row.title,row.body].join('\n').replace(/\s+/g,' ').trim().slice(0,700)
  if (!prefix || row.chunk !== prefix) return
  const norm = Math.sqrt(values.reduce((sum,n) => sum + n*n,0))
  if (!Number.isFinite(norm) || norm === 0) return
  return values.map(n => n/norm)
}

export function compareNetworkVectors(focus: VectorRow, candidates: VectorRow[]) {
  const source = currentVector(focus)
  if (!source) return []
  return candidates.flatMap(row => {
    if (row.id === focus.id || row.model !== focus.model || row.revision !== focus.revision) return []
    const other = currentVector(row)
    if (!other || source.length !== other.length) return []
    const similarity = source.reduce((sum,v,i) => sum + v*other[i],0)
    return similarity >= 0.72 ? [{ id: row.id, version: row.version, similarity }] : []
  }).sort((a,b) => b.similarity - a.similarity).slice(0,20)
}

const readVector = `
  SELECT c.knowledge_id AS id, d.source_updated_at AS version, c.embedding_model AS model,
         c.embedding_version AS revision, c.embedding, c.text AS chunk, d.title, d.body
  FROM lifeos_knowledge_chunks c
  INNER JOIN lifeos_knowledge_documents d USING (room_id, knowledge_id)
  WHERE c.room_id = $1 AND c.chunk_index = 0 AND c.embedding IS NOT NULL
`

export async function similarKnowledge(room: SyncRoom, id: string, version: string) {
  const { roomId } = room
  if (!databaseConfigured()) return []
  const allowed = new Map(documentsFromLifeOs(room.snapshot?.lifeOs)
    .filter(doc => doc.privacy !== 'private').map(doc => [doc.id, doc.updatedAt]))
  if (allowed.get(id) !== version) return []
  const { rows: [source] } = await databaseQuery<VectorRow>(
    readVector + ' AND c.knowledge_id = $2 AND d.source_updated_at = $3', [roomId,id,version])
  if (!source || !currentVector(source)) return []
  const { rows } = await databaseQuery<VectorRow>(readVector + `
    AND c.knowledge_id <> $2 AND c.embedding_model = $3 AND c.embedding_version = $4
    AND c.knowledge_id = ANY($5::text[])
    ORDER BY d.source_updated_at DESC, c.knowledge_id LIMIT 750
  `, [roomId,id,source.model,source.revision,[...allowed.keys()]])
  return compareNetworkVectors(source,rows.filter(row => allowed.get(row.id) === row.version))
}
