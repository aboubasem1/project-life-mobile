import { reviewDocument } from './documentReview'

export const maxImportBytes = 20 * 1024 * 1024
const maxPdfTextChars = 30_000
const maxDecodedBytes = 2_000_000
const maxStreams = 400

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') throw Error('PDF-Dekomprimierung wird von diesem Browser nicht unterstützt.')
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

function readLiteralString(content: string, start: number): [string, number] {
  let i = start + 1
  let out = ''
  let depth = 1
  const escapes: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }
  while (i < content.length && depth > 0) {
    const ch = content[i]
    if (ch === '\\') {
      const esc = content[i + 1]
      if (esc >= '0' && esc <= '7') {
        let octal = ''
        let j = i + 1
        while (j < content.length && octal.length < 3 && content[j] >= '0' && content[j] <= '7') {
          octal += content[j]
          j++
        }
        out += String.fromCharCode(parseInt(octal, 8) & 0xff)
        i = j
        continue
      }
      if (esc === '\r' || esc === '\n') {
        i += esc === '\r' && content[i + 2] === '\n' ? 3 : 2
        continue
      }
      out += escapes[esc] ?? esc
      i += 2
      continue
    }
    if (ch === '(') depth++
    else if (ch === ')') {
      depth--
      if (depth === 0) {
        i++
        break
      }
    }
    out += ch
    i++
  }
  // UTF-16BE strings start with the FE FF byte order mark.
  if (out.charCodeAt(0) === 0xfe && out.charCodeAt(1) === 0xff) {
    return [decodeUtf16Be(out.slice(2)), i]
  }
  return [out, i]
}

function decodeUtf16Be(text: string): string {
  let wide = ''
  for (let j = 0; j + 1 < text.length; j += 2) {
    wide += String.fromCharCode((text.charCodeAt(j) << 8) | text.charCodeAt(j + 1))
  }
  return wide
}

function readHexString(content: string, start: number): [string, number] {
  const end = content.indexOf('>', start)
  if (end === -1) return ['', start + 1]
  const hex = content.slice(start + 1, end).replace(/[^0-9a-fA-F]/g, '')
  const bytes = (hex.length % 2 ? hex + '0' : hex).match(/.{2}/g) ?? []
  const text = String.fromCharCode(...bytes.map(byte => parseInt(byte, 16)))
  if (text.charCodeAt(0) === 0xfe && text.charCodeAt(1) === 0xff) {
    return [decodeUtf16Be(text.slice(2)), end + 1]
  }
  // Hex strings without a BOM that carry zero bytes are UTF-16BE as well.
  if (text.includes('\x00') && text.length % 2 === 0) {
    return [decodeUtf16Be(text), end + 1]
  }
  return [text, end + 1]
}

function readWord(content: string, start: number): string {
  let end = start
  while (end < content.length && /[A-Za-z0-9'"*]/.test(content[end])) end++
  return content.slice(start, end)
}

/** Extracts text-showing operators (Tj, TJ, ', ") from a single PDF content stream. */
function extractContentText(content: string): string {
  const lines: string[] = []
  let current = ''
  let i = 0
  const flush = () => {
    if (current.trim()) lines.push(current.trim())
    current = ''
  }
  while (i < content.length) {
    const ch = content[i]
    if (ch === '(') {
      const [value, next] = readLiteralString(content, i)
      current += value
      i = next
      continue
    }
    if (ch === '[') {
      i++
      while (i < content.length && content[i] !== ']') {
        if (content[i] === '(') {
          const [value, next] = readLiteralString(content, i)
          current += value
          i = next
          continue
        }
        i++
      }
      i++
      continue
    }
    if (ch === '<' && content[i + 1] !== '<') {
      const [value, next] = readHexString(content, i)
      current += value
      i = next
      continue
    }
    if (ch === '<') {
      i += 2
      continue
    }
    if (/[A-Za-z'"*]/.test(ch)) {
      const operator = readWord(content, i)
      i += operator.length
      // Text positioning and newline operators end the current line.
      if (operator === 'Td' || operator === 'TD' || operator === 'T*' || operator === 'ET'
        || operator === "'" || operator === '"') flush()
      continue
    }
    i++
  }
  flush()
  return lines.join('\n')
}

/**
 * Reads the embedded text layer of a PDF locally — no upload, no model call.
 * Supports uncompressed and FlateDecode streams; rejects encrypted or scanned
 * PDFs with a clear error instead of silently returning nothing.
 */
export async function extractPdfText(bytes: Uint8Array): Promise<string> {
  if (bytes.length > maxImportBytes) throw Error('PDF ist größer als 20 MB.')
  const raw = new TextDecoder('latin1').decode(bytes)
  if (!raw.startsWith('%PDF-')) throw Error('Kein PDF erkannt.')
  if (raw.includes('/Encrypt')) throw Error('PDF ist verschlüsselt und kann nicht gelesen werden.')
  const parts: string[] = []
  let at = raw.indexOf('stream')
  while (at !== -1 && parts.length < maxStreams) {
    // Only a real "stream" keyword: not mid-word, followed by an EOL per the PDF spec.
    if (/[a-zA-Z]/.test(raw[at - 1] ?? '') || !/^(\r\n|\r|\n)/.test(raw.slice(at + 6, at + 8))) {
      at = raw.indexOf('stream', at + 6)
      continue
    }
    let dataStart = at + 6
    if (raw[dataStart] === '\r') dataStart++
    if (raw[dataStart] === '\n') dataStart++
    const end = raw.indexOf('endstream', dataStart)
    if (end === -1) break
    const dictStart = raw.lastIndexOf('<<', at)
    const dict = dictStart !== -1 ? raw.slice(dictStart, at) : ''
    let content: Uint8Array | undefined
    if (dict.includes('/FlateDecode')) {
      try {
        // DecompressionStream is strict: drop the EOL padding before "endstream".
        let streamEnd = end
        while (streamEnd > dataStart && (bytes[streamEnd - 1] === 10 || bytes[streamEnd - 1] === 13)) streamEnd--
        content = await inflate(bytes.subarray(dataStart, streamEnd))
      } catch {
        content = undefined
      }
    } else if (!/\/(DCTDecode|JPXDecode|CCITTFaxDecode|RunLengthDecode|ASCII85Decode|ASCIIHexDecode|LZWDecode)/.test(dict)) {
      content = bytes.subarray(dataStart, end)
    }
    if (content) {
      const decoded = new TextDecoder('latin1').decode(content.subarray(0, maxDecodedBytes))
      const text = /\b(BT|Tj|TJ)\b/.test(decoded) ? extractContentText(decoded) : ''
      if (text.trim()) parts.push(text)
    }
    at = raw.indexOf('stream', end + 9)
  }
  const text = parts.join('\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
  if (!text) throw Error('PDF enthält keinen lesbaren Text (vermutlich gescannt).')
  if (text.length > maxPdfTextChars) throw Error('PDF-Text ist länger als 30.000 Zeichen.')
  return text
}

export type ImportMetaSuggestion = {
  title: string
  tags: string[]
  projectId?: string
  kind: string
  dates: string[]
  amounts: string[]
}

const KIND_TAGS: Record<string, string> = {
  Rechnung: 'rechnung',
  Mahnung: 'mahnung',
  Vertrag: 'vertrag',
  Dokument: 'dokument',
}

/** Derives editable suggestions (title, tags, project) from imported text — local heuristics only. */
export function suggestDocumentMeta(
  text: string,
  projects: Array<{ id: string; label: string }> = [],
): ImportMetaSuggestion {
  const review = reviewDocument(text)
  const title = text.split('\n').map(line => line.trim()).find(line => line.length >= 4)?.slice(0, 120) || 'Dokument'
  const tags: string[] = []
  const push = (tag: string) => {
    const clean = tag.toLowerCase().replace(/[^\wäöüß-]/g, '')
    if (clean.length >= 2 && !tags.includes(clean) && tags.length < 5) tags.push(clean)
  }
  push(KIND_TAGS[review.kind] ?? 'dokument')
  for (const match of text.matchAll(/#([\wäöüß-]{2,24})/g)) push(match[1])
  const lower = text.toLowerCase()
  const project = projects.find(item => item.label.trim().length >= 3 && lower.includes(item.label.trim().toLowerCase()))
  return { title, tags, projectId: project?.id, kind: review.kind, dates: review.dates, amounts: review.amounts }
}

/** Filename-based suggestions for photos and screenshots (no text extraction without an OCR engine). */
export function suggestImageMeta(fileName: string): { title: string; tags: string[] } {
  const base = fileName.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
  const title = base.slice(0, 120) || 'Foto'
  const generic = new Set(['img', 'foto', 'image', 'screenshot', 'scan', 'photo', 'dsc', 'bild', 'pic', 'vollbild'])
  const tags: string[] = []
  for (const token of base.toLowerCase().split(/[^äöüßa-z0-9]+/)) {
    if (token.length < 3 || /^\d+$/.test(token) || generic.has(token) || tags.includes(token)) continue
    tags.push(token)
    if (tags.length >= 5) break
  }
  return { title, tags }
}
