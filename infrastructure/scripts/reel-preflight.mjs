// Node 22+. Read-only. No API credentials, uploads or state updates.
// node infrastructure/scripts/reel-preflight.mjs --dir ./Reels [--health]
import { listVideos } from './reel-batch-import.mjs'
import { lstat, readFile, realpath, open } from 'node:fs/promises'
import { constants } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

export async function health(request = fetch) {
  try {
    const response = await request('https://vps-01d88277.vps.ovh.net/api/health',
      { signal: AbortSignal.timeout(20000), redirect: 'error', cache: 'no-store' })
    if (!response.ok) return { status: 'unavailable' }
    const data = await response.json()
    if (data?.service !== 'life-os') return { status: 'unknown' }
    const r = data.reelProcessing
    const checks = {
      api: data.ok === true && data.status === 'ok',
      database: data.database?.status === 'ok',
      storage: data.objectStorage?.status === 'ok',
      worker: r?.worker === 'ok',
      transcription: r?.transcription === 'configured',
      analysis: r?.analysis === 'configured'
    }
    return { status: Object.values(checks).every(Boolean) ? 'ok' : 'degraded',
      checks, optionalJevConfigured: r?.jev === 'configured' }
  } catch { return { status: 'unavailable' } }
}

async function ledger(folder) {
  const path = join(folder, '.lifeos-reel-batch-state.json')
  let info
  try { info = await lstat(path) }
  catch (error) {
    if (error.code === 'ENOENT') return { completed: {}, pending: {}, present: false }
    throw error
  }
  if (!info.isFile()) throw Error('Invalid state path')
  const { completed, pending = {} } = JSON.parse(await readFile(path, 'utf8'))
  for (const map of [completed, pending]) {
    if (!map || typeof map !== 'object' || Array.isArray(map) ||
        Object.entries(map).some(([key, value]) => !/^[a-f0-9]{64}$/.test(key) ||
          !value || typeof value !== 'object' || Array.isArray(value))) throw Error('Invalid ledger')
  }
  return { completed, pending, present: true }
}

export async function audit(dir) {
  const folder = await realpath(dir)
  const state = await ledger(folder)
  const paths = await listVideos(folder)
  const seen = new Set()
  const counts = { fresh: 0, pending: 0, completed: 0, duplicates: 0,
    empty: 0, oversized: 0, unstable: 0, unreadable: 0 }
  let freshBytes = 0
  for (const path of paths) {
    try {
      const before = await lstat(path)
      if (!before.isFile()) { counts.unstable++; continue }
      if (!before.size) { counts.empty++; continue }
      if (before.size > 512 * 1024 ** 2) { counts.oversized++; continue }
      if (Date.now() - before.mtimeMs < 180000) { counts.unstable++; continue }
      const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
      const hash = createHash('sha256')
      try {
        const stream = file.createReadStream({ autoClose: false, end: before.size - 1 })
        for await (const chunk of stream) hash.update(chunk)
        const after = await lstat(path)
        if (stream.bytesRead !== before.size ||
            ['ino','dev','ctimeMs','mtimeMs','size'].some(k => before[k] !== after[k])) {
          counts.unstable++
          continue
        }
      } finally { await file.close() }
      const key = hash.digest('hex')
      if (seen.has(key)) { counts.duplicates++; continue }
      seen.add(key)
      if (state.completed[key]) counts.completed++
      else if (state.pending[key]) counts.pending++
      else { counts.fresh++; freshBytes += before.size }
    } catch { counts.unreadable++ }
  }
  return { found: paths.length, ledgerPresent: state.present, counts, freshBytes,
    minimumNewBatchesAt25: Math.ceil(counts.fresh / 25) }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const { values } = parseArgs({ options: { dir: { type: 'string' }, health: { type: 'boolean' } } })
    if (!values.dir && !values.health) throw Error()
    const local = values.dir ? await audit(values.dir) : undefined
    const server = values.health ? await health() : undefined
    console.log(JSON.stringify({ local, server }, null, 2))
    if ((server && server.status !== 'ok') || local?.counts.unreadable) process.exitCode = 2
  } catch {
    console.error('Prüfung abgebrochen. Ordner, Importstatus und Parameter prüfen: --dir ./Reels und/oder --health')
    process.exitCode = 1
  }
}
