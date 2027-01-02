import { test, expect } from 'vitest'
import { extractPdfText, maxImportBytes, ocrHandoff, planFileImport, suggestDocumentMeta } from './fileImport'
import { readDocumentText } from './documentReview'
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
  return concat(chunks)
}

function concat(chunks: Uint8Array[]): Uint8Array {
  const size = chunks.reduce((total, chunk) => total + chunk.length, 0)
  const out = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

function part(number: number, body: string, stream?: Uint8Array): Uint8Array {
  if (!stream) return new TextEncoder().encode(`${number} 0 obj\n${body}\nendobj\n`)
  return concat([
    new TextEncoder().encode(`${number} 0 obj\n${body}\nstream\n`),
    stream,
    new TextEncoder().encode('\nendstream\nendobj\n'),
  ])
}

/**
 * A realistic two-page invoice PDF: catalog, page tree, one FlateDecode text page,
 * one page with an uncompressed content stream and a DCTDecode photo, xref and trailer.
 */
async function realisticInvoicePdf(): Promise<Uint8Array> {
  const page1 = await deflate(new TextEncoder().encode(
    'BT /F1 12 Tf 72 720 Td (Werkstatt Rechnung) Tj 0 -14 Td (Drucker\\366l 49,90 EUR) Tj ET',
  ))
  const page2 = new TextEncoder().encode('BT 72 700 Td (Zahlbar bis 28.02.2027) Tj ET')
  const photo = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 1, 0, 2, 0xff, 0xd9])
  return concat([
    new TextEncoder().encode('%PDF-1.4\n'),
    part(1, '<< /Type /Catalog /Pages 2 0 R >>'),
    part(2, '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>'),
    part(3, '<< /Type /Page /Parent 2 0 R /Contents 6 0 R >>'),
    part(4, '<< /Type /Page /Parent 2 0 R /Contents 7 0 R /Resources << /XObject << /Im0 5 0 R >> >> >>'),
    part(5, '<< /Type /XObject /Subtype /Image /Filter /DCTDecode /Width 2 /Height 2 >>', photo),
    part(6, '<< /Filter /FlateDecode /Length 96 >>', page1),
    part(7, '<< /Length 64 >>', page2),
    new TextEncoder().encode(
      'xref\n0 8\n0000000000 65535 f \ntrailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n0\n%%EOF\n',
    ),
  ])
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

test('reads both pages of a realistic mixed invoice, photo stream ignored', async () => {
  const text = await extractPdfText(await realisticInvoicePdf())
  expect(text).toBe('Werkstatt Rechnung\nDruckeröl 49,90 EUR\nZahlbar bis 28.02.2027')
})

test('rejects non-PDF, encrypted, oversized files and overlong text', async () => {
  await expect(extractPdfText(new TextEncoder().encode('not a pdf'))).rejects.toThrow('Kein PDF')
  await expect(extractPdfText(pdf('<< /Encrypt << /V 1 >> >>', '(x) Tj'))).rejects.toThrow('verschlüsselt')
  await expect(extractPdfText(new Uint8Array(maxImportBytes + 1))).rejects.toThrow('20 MB')
  await expect(extractPdfText(pdf('<< >>', `(${'x'.repeat(30_001)}) Tj`))).rejects.toThrow('30.000')
})

test('hands scanned PDFs to the existing Tesseract and Poppler toolchain', async () => {
  const scan = new TextEncoder().encode('q 100 0 0 100 0 0 cm /Im0 Do Q')
  await expect(extractPdfText(pdf('<< >>', scan))).rejects.toThrow('gescannt')
  await expect(extractPdfText(pdf('<< >>', scan))).rejects.toThrow(/document_import\.py/)
  expect(ocrHandoff).toContain('Tesseract')
  expect(ocrHandoff).toContain('Poppler')
})

test('aborts a PDF with too many streams instead of grinding on', async () => {
  const content = await deflate(new TextEncoder().encode('BT (x) Tj ET'))
  const chunks: Uint8Array[] = [new TextEncoder().encode('%PDF-1.4\n')]
  for (let index = 0; index < 201; index++) {
    chunks.push(part(index, '<< /Filter /FlateDecode /Length 32 >>', content))
  }
  chunks.push(new TextEncoder().encode('trailer\n<< /Root 2 0 R >>\n%%EOF\n'))
  await expect(extractPdfText(concat(chunks))).rejects.toThrow('zu komplex')
})

test('routes imports by file metadata before reading any bytes', () => {
  expect(planFileImport({ name: 'Rechnung.PDF', type: '', size: 100 })).toEqual({ kind: 'pdf' })
  expect(planFileImport({ name: 'scan.pdf', type: 'application/pdf', size: maxImportBytes })).toEqual({ kind: 'pdf' })
  expect(planFileImport({ name: 'gross.pdf', type: 'application/pdf', size: maxImportBytes + 1 }))
    .toEqual({ kind: 'unsupported', reason: expect.stringContaining('20 MB') })
  // Mobile imports: iOS screenshots, camera photos and unknown types get the OCR handoff.
  expect(planFileImport({ name: 'IMG_20270102_0001.PNG', type: 'image/png', size: 4000 }))
    .toEqual({ kind: 'unsupported', reason: expect.stringContaining('document_import.py') })
  expect(planFileImport({ name: 'Foto.HEIC', type: 'image/heic', size: 900_000 }))
    .toEqual({ kind: 'unsupported', reason: expect.stringContaining('Tesseract') })
})

test('the Markdown output of the local OCR toolchain imports through the text path', () => {
  const ocrOutput = 'OCR Seite 2\nWerkstatt Rechnung\nDruckeröl 49,90 €\nZahlbar bis 02.01.2027\n#druckerei'
  const text = readDocumentText('scan.md', ocrOutput)
  const suggestion = suggestDocumentMeta(text, [{ id: 'p1', label: 'Werkstatt' }, { id: 'p2', label: 'Küche' }])
  expect(suggestion.kind).toBe('Rechnung')
  expect(suggestion.title).toBe('OCR Seite 2')
  expect(suggestion.projectId).toBe('p1')
  expect(suggestion.tags).toContain('rechnung')
  expect(suggestion.tags).toContain('druckerei')
  expect(suggestion.amounts).toEqual(['49,90 €'])
  expect(suggestion.dates).toEqual(['2027-01-02'])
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
