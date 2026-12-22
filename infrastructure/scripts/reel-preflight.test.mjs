import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile, utimes, truncate, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { audit, health } from './reel-preflight.mjs'

const digest = value => createHash('sha256').update(value).digest('hex')
test('partitions files once and leaves ledger and folder untouched', async t => {
  const d = await mkdtemp(join(tmpdir(), 'reel-'))
  t.after(() => rm(d, { recursive: true, force: true }))
  for (const [name, data] of Object.entries({ 'a.mp4':'new','b.MOV':'new','c.mp4':'done',
    'd.webm':'waiting','e.mp4':'','f.mp4':'big','g.mp4':'recent','note.txt':'skip' })) {
    const path = join(d, name)
    await writeFile(path, data)
    if (data === 'big') await truncate(path, 512 * 1024 ** 2 + 1)
    if (data !== 'recent') await utimes(path, 1, 1)
  }
  assert.equal((await audit(d)).ledgerPresent, false)
  const ledger = join(d, '.lifeos-reel-batch-state.json')
  const json = JSON.stringify({ completed: { [digest('done')]: {} }, pending: { [digest('waiting')]: {} } })
  await writeFile(ledger, json)
  const names = await readdir(d)
  const result = await audit(d)
  assert.deepEqual(result, {found:7,ledgerPresent:true,counts:{fresh:1,duplicates:1,completed:1,
    pending:1,empty:1,oversized:1,unstable:1,unreadable:0},freshBytes:3,minimumNewBatchesAt25:1})
  assert.deepEqual(await readdir(d), names)
  assert.equal(await readFile(ledger,'utf8'),json)
  await writeFile(ledger, '{}')
  await assert.rejects(audit(d))
})
test('worker and credentials matter even with green API', async () => {
  const data = {service:'life-os',status:'ok',ok:true,database:{status:'ok'},objectStorage:{status:'ok'},
    reelProcessing:{worker:'ok',transcription:'configured',analysis:'configured'}}
  const get = async () => Response.json(data)
  assert.equal((await health(get)).status,'ok')
  data.reelProcessing.worker = 'disabled'
  assert.equal((await health(get)).status,'degraded')
  data.reelProcessing.worker = 'ok'
  data.reelProcessing.analysis = 'missing_key'
  assert.equal((await health(get)).status,'degraded')
  assert.equal((await health(async () => { throw Error() })).status,'unavailable')
})
