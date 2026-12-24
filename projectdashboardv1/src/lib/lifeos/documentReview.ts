export const maxDocumentBytes = 512 * 1024

export function readDocumentText(name: string, input: string): string {
  if (!/\.(md|txt|json)$/i.test(name) || input.includes('\0')) throw Error('Format nicht unterstützt.')
  let text = input.replace(/^\uFEFF/, '')
  if (/\.json$/i.test(name)) {
    const doc = JSON.parse(text)
    if (doc?.schema_name !== 'DoclingDocument' || !Array.isArray(doc.texts)) {
      throw Error('Docling-Export erwartet.')
    }
    text = doc.texts.map((block: unknown) =>
      block && typeof block === 'object' && 'text' in block && typeof block.text === 'string'
        ? block.text : '').filter(Boolean).join('\n')
  }
  text = text.trim()
  if (!text || text.length > 30000) throw Error('Text leer oder zu lang.')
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