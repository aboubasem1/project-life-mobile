import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export function context(scope) {
  const records = JSON.parse(readFileSync(new URL('./context.json', import.meta.url), 'utf8'))
  const selected = records.filter(record => record.scope === scope)
  if (!selected.length) throw Error('Unknown scope')
  return selected
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    console.log(JSON.stringify(context(process.argv[2]), null, 2))
  } catch {
    console.error('Index prüfen und einen Bereich angeben: lifeos, reels, ovh')
    process.exitCode = 1
  }
}
