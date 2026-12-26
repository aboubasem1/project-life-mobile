import type { KnowledgeItem } from './types'

export const maxMemoryBytes = 4 * 1024 * 1024
const encoder = new TextEncoder()
const marker = '\n\n## LifeOS v1\n\n```json\n'
const check = (ok: boolean) => { if (!ok) throw new Error('Ungültige oder geänderte LifeOS-Datei') }

function validate(item: KnowledgeItem) {
  check(!!item && typeof item === 'object' && !Array.isArray(item))
  const strings = ['id','title','summary','source','content','createdAt','updatedAt']
  const lists = ['topics','tags','ideas','needKeys','takeaways']
  const fields: Record<string, unknown> = item
  check(strings.every(k => typeof fields[k] === 'string') && !!item.title.trim() && !!item.id)
  check([item.createdAt,item.updatedAt].every(t => Number.isFinite(Date.parse(t))))
  check(['thought','article','webpage','document','book','research','import'].includes(item.type))
  check(Array.isArray(item.tags) && Array.isArray(item.topics))
  for (const [k,v] of Object.entries(item)) {
    if (v === undefined || strings.includes(k) || k === 'type') continue
    if (lists.includes(k)) check(Array.isArray(v) && v.every(x => typeof x === 'string'))
    else if (k === 'notes') check(typeof v === 'string')
    else if (k === 'sourceUrl') check(typeof v === 'string' && (!v || /^https?:\/\//i.test(v)))
    else if (k === 'areaLocked') check(typeof v === 'boolean')
    else if (k === 'privacy') check(v === 'private' || v === 'shareable')
    else if (k === 'confidence') check(Number.isFinite(v))
    else if (k === 'lifeArea') check(['work','health','growth','creativity','relationships','life'].includes(String(v)) && typeof v === 'string')
    else if (k === 'evidenceStatus') check(['verified','mixed','unverified','source_only'].includes(String(v)) && typeof v === 'string')
    else check(false)
  }
  check(!item.tags.some(t => t.startsWith('reel:') || t === 'import:reel'))
}

async function hash(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', encoder.encode(text))
  return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2,'0')).join('')
}

export async function exportMemory(item: KnowledgeItem) {
  validate(item)
  // Render plain text. Keep embeds, HTML and plugin syntax inert in the vault.
  const plain = (s: string) => s.replace(/[&<>`*_{}[\]()#+.!|~$%\\-]/g, c => '&#'+c.charCodeAt(0)+';')
  const sections = [['Kurzfassung',item.summary],['Inhalt',item.content],['Notizen',item.notes],
    ['Themen',item.topics.join(', ')],['Tags',item.tags.join(', ')],['Quelle',item.source]]
  const view = sections.map(([title,value]) => value ? '\n\n## '+title+'\n\n'+plain(value) : '').join('')
  const payload = '# '+plain(item.title.replace(/[\r\n]/g,' '))+view+marker+JSON.stringify(item,null,2)+'\n```\n'
  const digest = await hash(payload)
  const text = payload+'<!-- sha256 '+digest+' -->\n'
  check(encoder.encode(text).length <= maxMemoryBytes)
  return { text, name: 'LifeOS-'+(await hash(item.id)).slice(0,12)+'-'+digest.slice(0,12)+'.md' }
}

export async function readMemory(text: string): Promise<KnowledgeItem> {
  check(encoder.encode(text).length <= maxMemoryBytes)
  const data = text.replace(/\r\n/g,'\n')
  const offset = data.lastIndexOf(marker)
  check(offset > 0)
  const item = JSON.parse(data.slice(offset+marker.length, data.lastIndexOf('\n```\n')))
  check((await exportMemory(item)).text === data)
  return item
}

// Knowledge fields are primitives or ordered string lists. Ignore only copy identity and timestamps.
export function compareMemory(candidate: KnowledgeItem, library: readonly KnowledgeItem[]) {
  const keys = (item: KnowledgeItem) => Object.keys(item).filter(key =>
    key !== 'id' && key !== 'createdAt' && key !== 'updatedAt'
  ) as (keyof KnowledgeItem)[]
  const fields = keys(candidate)
  function matches(item: KnowledgeItem) {
    if (item.title !== candidate.title || item.content !== candidate.content) return false
    for (const key of new Set([...fields, ...keys(item)])) {
      const a = item[key], b = candidate[key]
      if (a === b) continue
      if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length ||
          a.some((value, i) => value !== b[i])) return false
    }
    return true
  }
  const original = library.find(item => item.id === candidate.id)
  const changed = !!original && !matches(original)
  const existing = original && !changed ? original : library.find(matches)
  return { existingId: existing?.id, changed }
}

// A matching copy elsewhere in the library does not verify the selected revision.
export function checkMemoryVersion(candidate: KnowledgeItem, selected: KnowledgeItem) {
  if (candidate.id !== selected.id) return 'other'
  if (compareMemory(candidate, [selected]).changed || candidate.createdAt !== selected.createdAt ||
      candidate.updatedAt !== selected.updatedAt) return 'different'
  return 'exact'
}
