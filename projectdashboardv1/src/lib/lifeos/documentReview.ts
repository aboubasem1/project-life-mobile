export const maxDocumentBytes = 512 * 1024

function tableText(tables: unknown): string[] {
  if (tables === undefined) return []
  if (!Array.isArray(tables)) throw Error('Ungültige Tabellen.')
  return tables.map((table, index) => {
    const cells: unknown = table?.data?.table_cells
    if (!Array.isArray(cells)) throw Error('Tabellenzellen fehlen.')
    // Sparse coordinates avoid allocating a grid based on untrusted dimensions.
    const rows = new Map<number, Map<number, string>>()
    for (const cell of cells) {
      const row = cell?.start_row_offset_idx
      const column = cell?.start_col_offset_idx
      if (!Number.isSafeInteger(row) || row < 0 || !Number.isSafeInteger(column) || column < 0 ||
          typeof cell.text !== 'string') throw Error('Ungültige Tabellenzelle.')
      const columns = rows.get(row) ?? new Map<number, string>()
      if (columns.has(column)) throw Error('Doppelte Tabellenzelle.')
      columns.set(column, cell.text.replace(/\s+/g, ' ').trim())
      rows.set(row, columns)
    }
    const lines = [...rows].sort(([a], [b]) => a - b).map(([, columns]) =>
      [...columns].sort(([a], [b]) => a - b).map(([, value]) => value).join(' | '))
    return cells.some(cell => cell.text.trim()) ? ['Tabelle ' + (index + 1), ...lines].join('\n') : ''
  }).filter(Boolean)
}

export function readDocumentText(name: string, input: string): string {
  if (!/\.(md|txt|json)$/i.test(name) || input.includes('\0')) throw Error('Format nicht unterstützt.')
  let text = input.replace(/^\uFEFF/, '')
  if (/\.json$/i.test(name)) {
    const doc = JSON.parse(text)
    if (doc?.schema_name !== 'DoclingDocument' || !Array.isArray(doc.texts)) {
      throw Error('Docling-Export erwartet.')
    }
    const blocks = doc.texts.map((block: unknown) =>
      block && typeof block === 'object' && 'text' in block && typeof block.text === 'string'
        ? block.text : '').filter(Boolean)
    text = [...blocks, ...tableText(doc.tables)].join('\n')
  }
  text = text.trim()
  if (!text || text.includes('\0') || text.length > 30000) throw Error('Text leer oder zu lang.')
  return text
}

export function reviewDocument(text: string) {
  const kind = /\b(mahnung|zahlungserinnerung)\b/i.test(text) ? 'Mahnung'
    : /\b(rechnung|rechnungsnummer|rechnungsbetrag)\b/i.test(text) ? 'Rechnung'
    : /\b(mietvertrag|vertrag|vertragsnummer)\b/i.test(text) ? 'Vertrag' : 'Dokument'
  const amounts = new Set<string>()
  const dates = new Set<string>()
  for (const line of text.slice(0, 32000).split(/\r?\n/)) {
    for (const match of line.matchAll(/(?<![\d.,])[-−]?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2})?\s*(?:€|EUR\b)/gi)) {
      if (amounts.size < 4) amounts.add(match[0].replace(/\s+/g,' '))
    }
    for (const match of line.matchAll(/(?:fällig(?:keit)?|zahlbar|zahlen|überweisen|frist|spätestens|bis)\b[^\d\n]{0,32}\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/gi)) {
      const [, day, month, year] = match
      const date = new Date(Date.UTC(+year, +month - 1, +day))
      if (date.getUTCDate() === +day && date.getUTCMonth() === +month - 1 && dates.size < 4) {
        dates.add(date.toISOString().slice(0,10))
      }
    }
  }
  return { kind, amounts: [...amounts], dates: [...dates].sort() }
}
