import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { gzipSync } from 'node:zlib'
import { agentAccessConfigured } from './avenkin-agent.js'
import { databaseQuery } from './database.js'
import { GITHUB_OWNER, GITHUB_REPO, PRODUCTION_BRANCH, github } from './developer-admin.js'
import { SyncHttpError } from './http-error.js'

/**
 * Coding jobs from YO. The gate on the host (infrastructure/gate) runs the agents and has no GitHub access.
 * Nothing leaves the server before the owner presses „Veröffentlichen“, and then exactly the change that was shown.
 */
export const CODE_SOURCE = 'LifeOS-Coding'
export type JoCodeFile = { path: string; added: number; removed: number; critical: boolean }
export type JoCodeState = 'queued' | 'running' | 'done' | 'failed' | 'stopped' | 'publishing' | 'published' | 'discarded'
export type JoCodeJob = {
  state: JoCodeState; agent: string | null; step: string; note: string; files: JoCodeFile[]; hash: string | null; prUrl: string | null; startedAt: string
}
type Row = {
  turn_id: string; state: JoCodeState; agent: string | null; step: string; note: string; files: Array<Omit<JoCodeFile, 'critical'>>; patch: string | null
  patch_hash: string | null; base: string | null; pr_url: string | null; published_at: Date | string | null; created_at: Date | string
}
type GateJob = { id: string; state: 'queued' | 'running' | 'done' | 'failed' | 'stopped'; agent: string | null; step: string; note: string; answer: string; files: Row['files']; base: string; patch?: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const WORKFLOW = 'yo-change.yml'
/** GitHub takes at most 65,535 characters for all inputs together. */
const MAX_PACKED = 60_000
const MAX_BRIEF = 2_000
const MAX_DIFF = 200_000
/** Mistakes here can lock the owner out, leak data or change the host. Shown in red, never blocked silently. */
const CRITICAL = /^(?:\.github\/|infrastructure\/|docker-compose|Dockerfile|(?:.*\/)?package(?:-lock)?\.json$|server\/(?:database|jo-policy|jo-code|sync-|agent-|developer-admin|http|chatgpt-|object-storage|room-writes|ai-budget)|projectdashboardv1\/src\/lib\/(?:deviceSync|storage)|(?:.*\/)?\.env)/
/** The token of a workflow may not change workflows. */
const UNPUBLISHABLE = /^\.github\/workflows\//

const socketPath = () => process.env.LIFEOS_GATE_SOCKET || '/run/lifeos-gate/gate.sock'
export const codeReady = (roomId: string) => agentAccessConfigured(roomId) && existsSync(socketPath())

/** „Code: …“ also works by voice and without the switch. */
export const codeCommand = (text: string) => /^(?:code|coding|programmiere?)\s*[:：]\s*(\S[\s\S]*)$/i.exec(text.trim())?.[1].trim() ?? null

class GateError extends Error {
  constructor(readonly status: number) { super('gate') }
}

function gate<T>(method: string, path: string, body?: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    const text = body === undefined ? undefined : JSON.stringify(body)
    const call = httpRequest({ socketPath: socketPath(), method, path, timeout: 15_000, headers: text ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) } : {} }, response => {
      const parts: Buffer[] = []
      let size = 0
      response.on('data', (part: Buffer) => {
        size += part.length
        if (size > 4_000_000) call.destroy(new GateError(502))
        else parts.push(part)
      })
      response.on('end', () => {
        if (response.statusCode !== 200) return reject(new GateError(response.statusCode ?? 502))
        try { resolve(JSON.parse(Buffer.concat(parts).toString('utf8')) as T) } catch { reject(new GateError(502)) }
      })
      response.on('error', () => reject(new GateError(502)))
    })
    call.on('timeout', () => call.destroy(new GateError(504)))
    call.on('error', error => reject(error instanceof GateError ? error : new GateError(502)))
    call.end(text)
  })
}

const gateMessage = (error: unknown) => {
  const status = error instanceof GateError ? error.status : 0
  if (status === 429) return new SyncHttpError(409, 'Es warten schon fünf Aufträge.')
  if (status === 409) return new SyncHttpError(409, 'Diese Änderung ist auf dem Server nicht mehr vorhanden. Starte einen neuen Auftrag.')
  return new SyncHttpError(503, 'Die Coding-Agents sind gerade nicht erreichbar.')
}

export type GateAgent = { name: string; installed: boolean; blockedUntil: number | null; near?: boolean; seenAt?: number | null }
/** What the gate knows about the limits of its agents, or null when it does not answer. */
export const gateAgents = () => gate<{ agents?: GateAgent[] }>('GET', '/health').then(health => Array.isArray(health.agents) ? health.agents : null, () => null)

const clip = (value: unknown, length: number) => typeof value === 'string' ? value.replaceAll('\0', '').slice(0, length) : ''
const runName = (turnId: string) => `yo-${turnId.slice(0, 8)}${turnId.slice(9, 13)}`

export function jobOf(row: Row): JoCodeJob {
  return {
    state: row.state, agent: row.agent, step: row.step, note: row.note, hash: row.patch_hash, prUrl: row.pr_url, startedAt: new Date(row.created_at).toISOString(),
    files: row.files.map(file => ({ ...file, critical: CRITICAL.test(file.path) })),
  }
}

export async function startCode(roomId: string, turnId: string, brief: string, agent: unknown, continueOf: unknown): Promise<void> {
  if (!codeReady(roomId)) throw new SyncHttpError(503, 'Coding aus YO ist auf dem Server nicht eingeschaltet.')
  if (!brief || brief.length > MAX_BRIEF) throw new SyncHttpError(422, `Beschreibe den Auftrag in höchstens ${MAX_BRIEF} Zeichen.`)
  if (agent !== undefined && agent !== 'claude' && agent !== 'codex') throw new SyncHttpError(422, 'Unbekannter Agent.')
  if (continueOf !== undefined) {
    if (typeof continueOf !== 'string' || !UUID.test(continueOf)) throw new SyncHttpError(422, 'Unbekannter Auftrag.')
    const before = await readJob(roomId, continueOf)
    if (!['done', 'failed', 'stopped'].includes(before.state)) throw new SyncHttpError(409, 'Dieser Auftrag lässt sich nicht mehr nachbessern.')
  }
  try {
    await gate('POST', '/jobs', { id: turnId, brief, ...(agent ? { agent } : {}), ...(continueOf ? { continueOf } : {}) })
  } catch (error) {
    // Without an answer it may have started. It must not run without a place in LifeOS.
    await gate('DELETE', `/jobs/${turnId}`).catch(() => undefined)
    throw gateMessage(error)
  }
  await databaseQuery('INSERT INTO lifeos_jo_jobs (turn_id, room_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [turnId, roomId])
  // The older change lives on in the new job, so only one of them can be published.
  if (continueOf) await databaseQuery(`UPDATE lifeos_jo_jobs SET state = 'discarded', note = 'Wird im nächsten Auftrag nachgebessert.', patch = NULL, updated_at = now() WHERE turn_id = $1 AND room_id = $2`, [continueOf, roomId])
}

async function readJob(roomId: string, turnId: string): Promise<Row> {
  const result = await databaseQuery<Row>('SELECT * FROM lifeos_jo_jobs WHERE turn_id = $1 AND room_id = $2', [turnId, roomId])
  if (!result.rows[0]) throw new SyncHttpError(404, 'Auftrag nicht gefunden.')
  return result.rows[0]
}

/** Brings running jobs up to date. LifeOS asks only while the owner looks, the gate keeps the result until then. */
export async function refreshJobs(roomId: string): Promise<void> {
  const open = await databaseQuery<Row>(`SELECT * FROM lifeos_jo_jobs WHERE room_id = $1 AND state IN ('queued', 'running', 'publishing')`, [roomId])
  await Promise.all(open.rows.map(row => (row.state === 'publishing' ? refreshPublish(roomId, row) : refreshRun(roomId, row)).catch(() => undefined)))
}

async function refreshRun(roomId: string, row: Row): Promise<void> {
  let job: GateJob
  try {
    job = await gate<GateJob>('GET', `/jobs/${row.turn_id}`)
    // Everything of a finished job arrives together, so a change without its text can never be shown.
    if (job.state === 'done' && job.files.length) job = await gate<GateJob>('GET', `/jobs/${row.turn_id}/patch`)
  } catch (error) {
    if (!(error instanceof GateError) || error.status !== 404) return
    await databaseQuery(`UPDATE lifeos_jo_jobs SET state = 'failed', step = '', note = 'Der Auftrag ist auf dem Server nicht mehr vorhanden.', updated_at = now() WHERE turn_id = $1 AND room_id = $2`, [row.turn_id, roomId])
    return
  }
  const patch = job.state === 'done' && job.patch ? job.patch : null
  if (job.state === 'done' && job.files.length && !patch) return
  const files = (Array.isArray(job.files) ? job.files : []).slice(0, 300).map(file => ({ path: clip(file.path, 300), added: Number(file.added) || 0, removed: Number(file.removed) || 0 }))
  await databaseQuery(`
    UPDATE lifeos_jo_jobs SET state = $3, agent = $4, step = $5, note = $6, answer = $7, files = $8::jsonb, patch = $9, patch_hash = $10, base = $11, updated_at = now()
    WHERE turn_id = $1 AND room_id = $2 AND state IN ('queued', 'running')
  `, [row.turn_id, roomId, job.state, clip(job.agent, 20) || null, clip(job.step, 80), clip(job.note, 300), clip(job.answer, 4_000), JSON.stringify(files), patch,
    patch && createHash('sha256').update(patch).digest('hex'), clip(job.base, 40) || null])
  // The answer also belongs to the message, so copying and the chat list work as everywhere.
  if (job.answer) await databaseQuery('UPDATE lifeos_jo_turns SET answer = $3 WHERE id = $1 AND room_id = $2', [row.turn_id, roomId, clip(job.answer, 4_000)])
}

export async function stopCode(roomId: string, turnId: string): Promise<void> {
  const row = await readJob(roomId, turnId)
  if (row.state !== 'queued' && row.state !== 'running') return
  await gate('POST', `/jobs/${turnId}/stop`, {}).catch(error => { throw gateMessage(error) })
}

export async function discardCode(roomId: string, turnId: string): Promise<void> {
  const row = await readJob(roomId, turnId)
  if (!['done', 'failed', 'stopped'].includes(row.state)) throw new SyncHttpError(409, 'Dieser Auftrag lässt sich nicht verwerfen.')
  await gate('DELETE', `/jobs/${turnId}`).catch(() => undefined)
  await databaseQuery(`UPDATE lifeos_jo_jobs SET state = 'discarded', patch = NULL, note = '', updated_at = now() WHERE turn_id = $1 AND room_id = $2 AND state IN ('done', 'failed', 'stopped')`, [turnId, roomId])
}

/** Before messages are deleted: their agents must not go on without a place to report to. */
export async function removeJobs(roomId: string, chat?: string | null): Promise<void> {
  const rows = await databaseQuery<{ turn_id: string }>(`
    SELECT job.turn_id FROM lifeos_jo_jobs job JOIN lifeos_jo_turns turn ON turn.id = job.turn_id
    WHERE job.room_id = $1 AND job.state IN ('queued', 'running', 'done', 'failed', 'stopped') AND ($2 OR turn.chat_id IS NOT DISTINCT FROM $3::uuid)
  `, [roomId, chat === undefined, chat ?? null])
  for (const row of rows.rows) {
    await gate('DELETE', `/jobs/${row.turn_id}`).catch(error => {
      // Unknown there is fine. Without an answer the job could still run, so nothing is deleted.
      if (!(error instanceof GateError) || error.status !== 404) throw gateMessage(error)
    })
  }
}

export async function codeDiff(roomId: string, turnId: string): Promise<{ hash: string | null; diff: string; cut: boolean }> {
  const row = await readJob(roomId, turnId)
  if (!row.patch) throw new SyncHttpError(404, 'Hier gibt es keine Änderung mehr.')
  return { hash: row.patch_hash, diff: row.patch.slice(0, MAX_DIFF), cut: row.patch.length > MAX_DIFF }
}

/** `hash` names the change the owner saw. Another one is never published in its place. */
export async function publishCode(roomId: string, turnId: string, hash: unknown): Promise<void> {
  const row = await readJob(roomId, turnId)
  if (row.state !== 'done' || !row.patch || !row.base) throw new SyncHttpError(409, 'Hier gibt es nichts zu veröffentlichen.')
  if (typeof hash !== 'string' || hash !== row.patch_hash) throw new SyncHttpError(409, 'Die Änderung ist nicht mehr dieselbe. Sieh sie dir noch einmal an.')
  if (row.files.some(file => UNPUBLISHABLE.test(file.path))) throw new SyncHttpError(422, 'Diese Änderung betrifft GitHub-Abläufe. YO kann sie nicht veröffentlichen.')
  if (!process.env.GITHUB_ADMIN_TOKEN?.trim()) throw new SyncHttpError(503, 'Der GitHub-Zugang fehlt auf dem Server.')
  const packed = gzipSync(row.patch, { level: 9 }).toString('base64')
  if (packed.length > MAX_PACKED) throw new SyncHttpError(413, 'Die Änderung ist zu groß zum Veröffentlichen. Teile den Auftrag auf.')
  const claimed = await databaseQuery(`UPDATE lifeos_jo_jobs SET state = 'publishing', note = '', published_at = now(), updated_at = now() WHERE turn_id = $1 AND room_id = $2 AND state = 'done'`, [turnId, roomId])
  if (!claimed.rowCount) throw new SyncHttpError(409, 'Diese Änderung wird schon veröffentlicht.')
  try {
    // GitHub is public, so neither the brief nor the answer goes along.
    await github(`/repos/${GITHUB_OWNER}/${GITHUB_REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
      method: 'POST', signal: AbortSignal.timeout(20_000), body: JSON.stringify({ ref: PRODUCTION_BRANCH, inputs: { request_id: runName(turnId), base: row.base, patch: packed } }),
    })
  } catch (error) {
    const status = (error as { status?: unknown }).status
    // A refusal is certain. Without an answer it may run, then the next look at GitHub tells.
    if (typeof status === 'number' && status >= 400 && status < 500) {
      await databaseQuery(`UPDATE lifeos_jo_jobs SET state = 'done', note = 'GitHub hat die Veröffentlichung abgelehnt.', updated_at = now() WHERE turn_id = $1 AND room_id = $2`, [turnId, roomId])
    }
  }
}

type Run = { id: number; status: string; conclusion: string | null; display_title?: string }

async function refreshPublish(roomId: string, row: Row): Promise<void> {
  const repo = `/repos/${GITHUB_OWNER}/${GITHUB_REPO}`
  const signal = AbortSignal.timeout(10_000)
  const settle = (state: JoCodeState, note: string, prUrl: string | null = null) => databaseQuery(
    `UPDATE lifeos_jo_jobs SET state = $3, note = $4, pr_url = $5, updated_at = now() WHERE turn_id = $1 AND room_id = $2 AND state = 'publishing'`, [row.turn_id, roomId, state, note, prUrl])
  const { workflow_runs: runs = [] } = await github<{ workflow_runs?: Run[] }>(`${repo}/actions/workflows/${WORKFLOW}/runs?event=workflow_dispatch&per_page=50`, { signal })
  // A second try has the same name, and the newest run comes first.
  const run = runs.find(item => item.display_title === `YO change ${runName(row.turn_id)}`)
  if (!run) {
    if (Date.now() - new Date(row.published_at ?? 0).getTime() > 180_000) await settle('done', 'Die Änderung ist nicht bei GitHub angekommen. Versuche es noch einmal.')
    return
  }
  if (run.status !== 'completed') {
    await databaseQuery(`UPDATE lifeos_jo_jobs SET step = 'GitHub prüft Typen, Tests und Build' WHERE turn_id = $1 AND room_id = $2`, [row.turn_id, roomId])
    return
  }
  if (run.conclusion !== 'success') {
    // No second try with the same change: an improved one is a new job with a name of its own.
    await settle('failed', 'Die Prüfung auf GitHub hat die Änderung abgelehnt. Nichts wurde veröffentlicht. Du kannst sie nachbessern lassen.')
    return
  }
  const pulls = await github<Array<{ html_url?: string }>>(`${repo}/pulls?state=all&head=${GITHUB_OWNER}:yo/${runName(row.turn_id)}`, { signal })
  const url = pulls[0]?.html_url
  const prefix = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/pull/`
  if (!url?.startsWith(prefix)) return
  await settle('published', '', url)
  await gate('DELETE', `/jobs/${row.turn_id}`).catch(() => undefined)
}

export async function jobsOf(roomId: string, turnIds: string[]): Promise<Map<string, JoCodeJob>> {
  if (!turnIds.length) return new Map()
  const result = await databaseQuery<Row>('SELECT * FROM lifeos_jo_jobs WHERE room_id = $1 AND turn_id = ANY($2::uuid[])', [roomId, turnIds])
  return new Map(result.rows.map(row => [row.turn_id, jobOf(row)]))
}
