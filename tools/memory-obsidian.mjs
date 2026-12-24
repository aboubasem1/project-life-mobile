// Run locally with Node 22.18+. No directory scans, network or agent registration.
import { constants } from 'node:fs'
import { link, lstat, open, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join, resolve } from 'node:path'
import { exportMemory, readMemory, maxMemoryBytes } from '../projectdashboardv1/src/lib/lifeos/memory.ts'

async function prepare(file) {
  if (!file.endsWith('.md') || !constants.O_NOFOLLOW || !(await lstat(file)).isFile()) throw Error()
  const input = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const stat = await input.stat()
    if (!stat.isFile() || stat.size > maxMemoryBytes) throw Error()
    const bytes = Buffer.alloc(stat.size + 1)
    let offset = 0
    while (offset < bytes.length) {
      const { bytesRead } = await input.read(bytes, offset, bytes.length - offset)
      if (!bytesRead) break
      offset += bytesRead
    }
    if (offset !== stat.size) throw Error()
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0,offset))
    return await exportMemory(await readMemory(raw))
  } finally { await input.close() }
}

async function publish(folder, target, text) {
  const temp = join(folder, '.lifeos-' + randomUUID() + '.tmp')
  const output = await open(temp, 'wx', 0o600)
  try {
    try {
      await output.writeFile(text)
      await output.sync()
    } finally { await output.close() }
    // Link a complete file exclusively. A competing writer cannot be overwritten.
    await link(temp, target)
  } finally { await unlink(temp) }
}

async function run(args) {
  const apply = args[0] === '--apply'
  const [folder, ...files] = apply ? args.slice(1) : args
  if (!folder || folder.startsWith('-') || !files.length || files.length > 10) {
    throw Error()
  }
  const root = resolve(folder)
  if (!(await lstat(root)).isDirectory()) throw Error()
  const batch = new Map()
  for (const file of files) {
    const { name, text } = await prepare(file)
    if (batch.has(name) && batch.get(name) !== text) throw Error()
    batch.set(name,text)
  }
  let added = 0, occupied = 0
  for (const [name,text] of batch) {
    const target = join(root,name)
    try {
      await lstat(target)
      occupied++
      continue
    } catch (error) { if (error.code !== 'ENOENT') throw error }
    if (apply) await publish(root,target,text)
    added++
  }
  console.log((apply ? 'Neu gespeichert' : 'Vorschau ohne Schreiben') + ' · ' + added +
    ' neu · ' + occupied + ' belegt und ungeprüft')
}

run(process.argv.slice(2)).catch(() => {
  console.error('Import abgebrochen. Auswahl, Sicherungen und Zielordner prüfen. Bereits angelegte Kopien bleiben erhalten.')
  process.exitCode = 1
})
