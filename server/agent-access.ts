import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { databaseConfigured, databaseQuery, databaseTransaction, type SqlQuery } from './database.js'
import { agentAccessConfigured } from './avenkin-agent.js'
import { swarmNotes } from './agent-swarm.js'
import { SyncHttpError } from './http-error.js'
import { authorizeDevice } from './jo-chat.js'
import { readSyncJson, syncJson } from './sync-core.js'

/**
 * Access of outside agents (Claude, ChatGPT, Hermes, Paperclip) to the LifeOS memory.
 * Agents read what the owner allowed and may only propose memory changes. A paired device decides on proposals.
 */
export type Agent = {
  id: string
  name: string
  canPropose: boolean
  canDelegate?: boolean
  /** May use the shared work log, see agent-swarm.ts. */
  canShare: boolean
  allowPrivate: boolean
  /** null means every life area. */
  areas: string[] | null
  createdAt: string
  lastUsedAt: string | null
}
export type AgentRow = {
  client_id: string | null; can_delegate: boolean; can_share: boolean
  id: string; room_id: string; name: string; can_propose: boolean; allow_private: boolean; areas: string[] | null
  created_at: Date | string; last_used_at: Date | string | null
}
export type ProposalStep = { title: string; note?: string; minutes?: number }
/** With steps it is a small project, without it is knowledge. */
export type Proposal = { id: string; agent: string; title: string; content: string; source: string; createdAt: string; steps?: ProposalStep[] }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const AREAS = new Set(['work', 'health', 'growth', 'creativity', 'relationships', 'life'])
const MAX_AGENTS = 20
const MAX_OPEN_PER_AGENT = 100
const MAX_IMPORT = 200
export const MAX_TITLE = 160
export const MAX_CONTENT = 4_000
export const MAX_SOURCE = 300
export const MAX_STEPS = 12
export const MAX_NOTE = 800

export const secretHash = (value: string) => createHash('sha256').update(value).digest('hex')
export const newSecret = () => randomBytes(32).toString('base64url')

/** Removes characters that can hide or reorder text on the approval screen. */
export function plainText(value: unknown, max: number): string {
  // eslint-disable-next-line no-control-regex
  return typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').trim().slice(0, max) : ''
}

/** Null when a step is missing its title or there are too many. */
export function readSteps(value: unknown): ProposalStep[] | null {
  if (!Array.isArray(value) || !value.length || value.length > MAX_STEPS) return null
  const steps: ProposalStep[] = []
  for (const item of value) {
    const raw = item && typeof item === 'object' ? item as Record<string, unknown> : {}
    const title = plainText(raw.title, MAX_TITLE).replace(/\s+/g, ' ')
    if (!title) return null
    const note = plainText(raw.note, MAX_NOTE)
    const minutes = typeof raw.minutes === 'number' && raw.minutes >= 1 && raw.minutes <= 1440 ? Math.round(raw.minutes) : undefined
    steps.push({ title, ...(note ? { note } : {}), ...(minutes ? { minutes } : {}) })
  }
  return steps
}

export function readCode(value: unknown): string {
  return typeof value === 'string' ? value.toUpperCase().replace(/[^A-Z0-9]/g, '') : ''
}

function agentOf(row: AgentRow): Agent {
  return {
    ...(row.client_id && (agentAccessConfigured(row.room_id) || row.can_delegate) ? { canDelegate: row.can_delegate } : {}),
    id: row.id, name: row.name, canPropose: row.can_propose, canShare: row.can_share, allowPrivate: row.allow_private, areas: row.areas,
    createdAt: new Date(row.created_at).toISOString(), lastUsedAt: row.last_used_at ? new Date(row.last_used_at).toISOString() : null,
  }
}

function readRights(body: Record<string, unknown>): { canPropose: boolean; allowPrivate: boolean; areas: string[] | null } {
  if (typeof body.canPropose !== 'boolean' || typeof body.allowPrivate !== 'boolean') throw new SyncHttpError(422, 'Ungültige Rechte.')
  const areas = body.areas
  if (areas !== null && !(Array.isArray(areas) && areas.length > 0 && areas.every(area => typeof area === 'string' && AREAS.has(area)))) {
    throw new SyncHttpError(422, 'Wähle mindestens einen Bereich.')
  }
  return { canPropose: body.canPropose, allowPrivate: body.allowPrivate, areas: areas as string[] | null }
}

async function insertAgent(query: SqlQuery, roomId: string, name: string, clientId: string | null, body: Record<string, unknown>): Promise<string> {
  const rights = readRights(body)
  const count = await query<{ count: string }>('SELECT count(*) FROM lifeos_agents WHERE room_id = $1', [roomId])
  if (Number(count.rows[0].count) >= MAX_AGENTS) throw new SyncHttpError(409, `Höchstens ${MAX_AGENTS} Agenten. Trenne zuerst einen.`)
  const id = randomUUID()
  await query(`
    INSERT INTO lifeos_agents (id, room_id, name, client_id, can_propose, allow_private, areas) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
  `, [id, roomId, name, clientId, rights.canPropose, rights.allowPrivate, rights.areas && JSON.stringify(rights.areas)])
  return id
}

export async function addProposal(input: {
  roomId: string; agentId: string | null; agentName: string; title: string; content: string; source: string; steps?: ProposalStep[]
}): Promise<'added' | 'known' | 'full'> {
  const hash = secretHash(`${input.title}\n${input.content}${input.steps ? `\n${JSON.stringify(input.steps)}` : ''}`.toLowerCase().replace(/\s+/g, ' '))
  const known = await databaseQuery('SELECT 1 FROM lifeos_memory_proposals WHERE room_id = $1 AND content_hash = $2', [input.roomId, hash])
  if (known.rowCount) return 'known'
  if (input.agentId) {
    const open = await databaseQuery<{ count: string }>(
      `SELECT count(*) FROM lifeos_memory_proposals WHERE agent_id = $1 AND status = 'open'`, [input.agentId])
    if (Number(open.rows[0].count) >= MAX_OPEN_PER_AGENT) return 'full'
  }
  const inserted = await databaseQuery(`
    INSERT INTO lifeos_memory_proposals (id, room_id, agent_id, agent_name, title, content, source, content_hash, steps)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb) ON CONFLICT DO NOTHING
  `, [randomUUID(), input.roomId, input.agentId, input.agentName, input.title, input.content, input.source, hash, input.steps ? JSON.stringify(input.steps) : null])
  return inserted.rowCount ? 'added' : 'known'
}

async function state(roomId: string, extra: Record<string, unknown> = {}): Promise<Response> {
  const [agents, proposals, notes] = await Promise.all([
    databaseQuery<AgentRow>('SELECT * FROM lifeos_agents WHERE room_id = $1 ORDER BY created_at, id', [roomId]),
    databaseQuery<{ id: string; agent_name: string; title: string; content: string; source: string; created_at: Date | string; steps: ProposalStep[] | null }>(`
      SELECT * FROM lifeos_memory_proposals WHERE room_id = $1 AND status = 'open' ORDER BY created_at DESC, id LIMIT 300
    `, [roomId]),
    swarmNotes(roomId),
  ])
  return syncJson({
    ok: true,
    agents: agents.rows.map(agentOf),
    notes,
    proposals: proposals.rows.map((row): Proposal => ({
      id: row.id, agent: row.agent_name, title: row.title, content: row.content, source: row.source, createdAt: new Date(row.created_at).toISOString(),
      ...(row.steps ? { steps: row.steps } : {}),
    })),
    ...extra,
  })
}

type PendingRequest = { secret_hash: string; client_id: string; client_name: string; redirect_uri: string }

async function findRequest(query: SqlQuery, code: string): Promise<PendingRequest> {
  const result = await query<PendingRequest>(`
    SELECT * FROM lifeos_agent_requests WHERE user_code = $1 AND status = 'pending' AND expires_at > now() FOR UPDATE
  `, [code])
  if (!result.rows[0]) throw new SyncHttpError(404, 'Dieser Code ist ungültig oder abgelaufen.')
  return result.rows[0]
}

/** Managed by the owner in LifeOS. Every route needs a paired device. */
export async function handleAgentAccess(request: Request): Promise<Response> {
  const { roomId } = await authorizeDevice(request)
  if (!databaseConfigured()) throw new SyncHttpError(503, 'Agenten brauchen die LifeOS-Datenbank.')
  const path = new URL(request.url).pathname.replace(/\/$/, '').slice('/api/agents'.length)
  if (request.method === 'GET' && !path) return state(roomId)
  if (request.method !== 'POST') return syncJson({ error: 'Not found' }, 404)
  const raw = await readSyncJson<unknown>(request)
  const body = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const id = typeof body.id === 'string' && UUID.test(body.id) ? body.id : ''

  switch (path) {
    case '/request': {
      const found = await databaseTransaction(query => findRequest(query, readCode(body.code)))
      return state(roomId, { request: { name: found.client_name, host: new URL(found.redirect_uri).hostname } })
    }
    case '/approve':
      await databaseTransaction(async query => {
        const found = await findRequest(query, readCode(body.code))
        const agentId = await insertAgent(query, roomId, found.client_name, found.client_id, body)
        await query(`UPDATE lifeos_agent_requests SET status = 'approved', agent_id = $2 WHERE secret_hash = $1`, [found.secret_hash, agentId])
      })
      return state(roomId)
    case '/deny':
      await databaseQuery(`UPDATE lifeos_agent_requests SET status = 'denied' WHERE user_code = $1 AND status = 'pending'`, [readCode(body.code)])
      return state(roomId)
    case '/key': {
      const name = plainText(body.name, 60)
      if (!name) throw new SyncHttpError(422, 'Gib dem Agenten einen Namen.')
      const key = `lm_${newSecret()}`
      await databaseTransaction(async query => {
        const agentId = await insertAgent(query, roomId, name, null, body)
        await query(`INSERT INTO lifeos_agent_tokens (token_hash, agent_id, kind) VALUES ($1, $2, 'access')`, [secretHash(key), agentId])
      })
      return state(roomId, { key })
    }
    case '/delegate': {
      if (!id || typeof body.enabled !== 'boolean') throw new SyncHttpError(422, 'Ungültige Freigabe.')
      if (body.enabled && !agentAccessConfigured(roomId)) throw new SyncHttpError(403, 'Agentensteuerung nicht eingerichtet.')
      const updated = await databaseQuery(
        'UPDATE lifeos_agents SET can_delegate = $3 WHERE id = $1 AND room_id = $2 AND client_id IS NOT NULL',
        [id, roomId, body.enabled])
      if (!updated.rowCount) throw new SyncHttpError(404, 'Keine passende OAuth-Verbindung.')
      return state(roomId)
    }
    case '/share': {
      if (!id || typeof body.enabled !== 'boolean') throw new SyncHttpError(422, 'Ungültige Freigabe.')
      const updated = await databaseQuery('UPDATE lifeos_agents SET can_share = $3 WHERE id = $1 AND room_id = $2', [id, roomId, body.enabled])
      if (!updated.rowCount) throw new SyncHttpError(404, 'Dieser Agent ist nicht mehr verbunden.')
      return state(roomId)
    }
    case '/note-remove':
      await databaseQuery('DELETE FROM lifeos_swarm_notes WHERE id = $1 AND room_id = $2', [id || null, roomId])
      return state(roomId)
    case '/update': {
      const rights = readRights(body)
      const updated = await databaseQuery(`
        UPDATE lifeos_agents SET can_propose = $3, allow_private = $4, areas = $5::jsonb WHERE id = $1 AND room_id = $2
      `, [id || null, roomId, rights.canPropose, rights.allowPrivate, rights.areas && JSON.stringify(rights.areas)])
      if (!updated.rowCount) throw new SyncHttpError(404, 'Dieser Agent ist nicht mehr verbunden.')
      return state(roomId)
    }
    case '/remove':
      await databaseQuery('DELETE FROM lifeos_agents WHERE id = $1 AND room_id = $2', [id || null, roomId])
      return state(roomId)
    case '/decide': {
      if (body.decision !== 'accepted' && body.decision !== 'rejected') throw new SyncHttpError(422, 'Ungültige Entscheidung.')
      await databaseQuery(`
        UPDATE lifeos_memory_proposals SET status = $3 WHERE id = $1 AND room_id = $2 AND status = 'open'
      `, [id || null, roomId, body.decision])
      return state(roomId)
    }
    case '/import': {
      const origin = plainText(body.origin, 60) || 'Import'
      const items = Array.isArray(body.items) ? body.items.map(item => plainText(item, MAX_CONTENT)).filter(Boolean) : []
      if (!items.length) throw new SyncHttpError(422, 'Füge mindestens eine Erinnerung ein.')
      if (items.length > MAX_IMPORT) throw new SyncHttpError(413, `Bitte höchstens ${MAX_IMPORT} Erinnerungen auf einmal.`)
      let added = 0
      for (const content of items) {
        const title = content.split('\n')[0].slice(0, 90)
        if (await addProposal({ roomId, agentId: null, agentName: origin, title, content, source: 'Eingefügt in LifeOS' }) === 'added') added += 1
      }
      return state(roomId, { added })
    }
    default:
      return syncJson({ error: 'Not found' }, 404)
  }
}
