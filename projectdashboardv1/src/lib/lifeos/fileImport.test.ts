import { test, expect } from 'vitest'
import { extractPdfText, maxImportBytes, suggestDocumentMeta, suggestImageMeta } from './fileImport'
import { classifyCapture, convertCapture, createCapture } from './domain'
import { searchLibrary } from './knowledgeRank'

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

function pdf(dict: string, stream: Uint8Array | string): Uint8Array {
  const bytes = typeof stream === 'string' ? new TextEncoder().encode(stream) : stream
  const chunks = [
    new TextEncoder().encode(`%PDF-1.4\n1 0 obj\n${dict}\nstream\n`),
    bytes,
    new TextEncoder().encode('\nendstream\nendobj\ntrailer\n<< /Root 2 0 R >>\n%%EOF\n'),
  ]
  const size = chunks.reduce((total, chunk) => total + chunk.length, 0)
  const out = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

test('reads text operators from an uncompressed PDF content stream', async () => {
  const content = 'BT /F1 12 Tf 72 720 Td (Rechnung) Tj ( ) Tj (12,50 EUR) Tj 0 -14 Td (F\\344llig am 29.02.2027) Tj ET'
  const text = await extractPdfText(pdf('<< /Length 120 >>', content))
  expect(text).toBe('Rechnung 12,50 EUR\nFällig am 29.02.2027')
})

test('inflates FlateDecode streams and keeps positioning line breaks', async () => {
  const content = 'BT 72 700 Td (Werkstatt) Tj T* Td [(Drucker) 250 (\\326l)] TJ ET'
  const text = await extractPdfText(pdf('<< /Filter /FlateDecode /Length 64 >>', await deflate(new TextEncoder().encode(content))))
  expect(text).toBe('Werkstatt\nDruckerÖl')
})

test('reads UTF-16BE and hex strings', async () => {
  const content = 'BT (\\376\\377\\000P) Tj <0052004F004E0045> Tj ET'
  expect(await extractPdfText(pdf('<< >>', content))).toBe('PRONE')
})

test('rejects non-PDF, encrypted, scanned and oversized imports', async () => {
  await expect(extractPdfText(new TextEncoder().encode('not a pdf'))).rejects.toThrow('Kein PDF')
  await expect(extractPdfText(pdf('<< /Encrypt << /V 1 >> >>', '(x) Tj'))).rejects.toThrow('verschlüsselt')
  const scanned = await deflate(new TextEncoder().encode('q 100 0 0 100 0 0 cm /Im0 Do Q'))
  await expect(extractPdfText(pdf('<< /Filter /FlateDecode >>', scanned))).rejects.toThrow('gescannt')
  await expect(extractPdfText(pdf('<< >>', `(${'x'.repeat(30_001)}) Tj`))).rejects.toThrow('30.000')
  expect(maxImportBytes).toBeGreaterThan(1024)
})

test('suggests document metadata, tags and a project from imported text', () => {
  const projects = [{ id: 'p1', label: 'Werkstatt' }, { id: 'p2', label: 'Küche' }]
  const suggestion = suggestDocumentMeta('Werkstatt Rechnung\nDruckeröl 49,90 €\nZahlbar bis 28.02.2027\n#druckerei', projects)
  expect(suggestion.kind).toBe('Rechnung')
  expect(suggestion.title).toBe('Werkstatt Rechnung')
  expect(suggestion.projectId).toBe('p1')
  expect(suggestion.tags).toContain('rechnung')
  expect(suggestion.tags).toContain('druckerei')
  expect(suggestion.amounts).toEqual(['49,90 €'])
  expect(suggestion.dates).toEqual(['2027-02-28'])
})

test('suggests image metadata from the file name without generic tokens', () => {
  const suggestion = suggestImageMeta('IMG_20270102_Werkstatt_neuer_Drucker.jpg')
  expect(suggestion.title).toBe('IMG 20270102 Werkstatt neuer Drucker')
  expect(suggestion.tags).toEqual(['werkstatt', 'neuer', 'drucker'])
  expect(suggestImageMeta('IMG_0001.jpg').tags).toEqual([])
})

test('imported tags and projects stay on the capture and make it searchable', () => {
  const suggestion = suggestDocumentMeta('Werkstatt Rechnung\nDruckeröl 49,90 €', [{ id: 'p1', label: 'Werkstatt' }])
  const capture = classifyCapture(
    createCapture({ raw: `${suggestion.title}\n${'Druckeröl 49,90 €'}`, tags: suggestion.tags, projectId: suggestion.projectId }),
    'knowledge',
  )
  expect(capture.tags).toEqual(suggestion.tags)
  expect(capture.projectId).toBe('p1')
  const knowledge = convertCapture(capture).knowledge
  expect(knowledge?.tags).toEqual(suggestion.tags)
  const docs = [{ id: 'k1', title: knowledge!.title, content: knowledge!.content, summary: knowledge!.summary, topics: [], tags: knowledge!.tags, source: knowledge!.source, updatedAt: knowledge!.updatedAt }]
  expect(searchLibrary(docs, '#rechnung')).toEqual(docs)
  expect(searchLibrary(docs, 'druckeröl')).toEqual(docs)
})
