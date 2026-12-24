import { test, expect } from 'vitest'
import { readDocumentText, reviewDocument } from './documentReview'

test('German dates must be valid and linked to a deadline phrase', () => {
  const result = reviewDocument('Rechnung vom 20.12.2026\nZahlbar bis 29.02.2027\nFällig am 3.1.2027\n1.234,56 € und 1.234,56 €')
  expect(result).toEqual({ kind: 'Rechnung', dates: ['2027-01-03'], amounts: ['1.234,56 €'] })
})
test('plain text, markdown and Docling text blocks', () => {
  expect(readDocumentText('a.JSON', JSON.stringify({ schema_name: 'DoclingDocument', texts: [{ text: 'Mahnung' }, null, { text: '12 EUR' }] }))).toBe('Mahnung\n12 EUR')
  expect(readDocumentText('a.md', ' Text ')).toBe('Text')
  expect(readDocumentText('a.txt', ' Text ')).toBe('Text')
  expect(reviewDocument('Mahnung, bis 29.02.2028').dates).toEqual(['2028-02-29'])
})
test('rejects invalid imports without silently truncating', () => {
  for (const [name, value] of [['a.json','{}'], ['a.txt',' '], ['a.pdf','abc'], ['a.md','x'.repeat(30001)]]) {
    expect(() => readDocumentText(name, value)).toThrow()
  }
})
function cell(row: number, col: number, text: string) {
  return { start_row_offset_idx: row, start_col_offset_idx: col, text }
}
function importTable(cells: unknown[], texts: unknown[] = []) {
  return readDocumentText('table.json', JSON.stringify({
    schema_name: 'DoclingDocument', texts, tables: [{ data: { table_cells: cells } }],
  }))
}

test('extracts amounts and deadlines from an unordered table-only export', () => {
  const raw = importTable([cell(1, 1, '02.01.2027'), cell(0, 1, '12\nEUR'),
    cell(1, 0, 'Fällig'), cell(0, 0, 'Summe')])
  expect(raw).toBe('Tabelle 1\nSumme | 12 EUR\nFällig | 02.01.2027')
  expect(reviewDocument(raw).dates).toEqual(['2027-01-02'])
  expect(reviewDocument(raw).amounts).toEqual(['12 EUR'])
})
test('keeps preceding text and emits merged cells only once', () => {
  expect(importTable([{ ...cell(0, 0, 'Gesamt'), col_span: 2 }, cell(0, 1000000000, '30 €')],
    [{ text: 'Rechnung' }])).toBe('Rechnung\nTabelle 1\nGesamt | 30 €')
})
test('refuses ambiguous, empty, corrupt or oversized table imports', () => {
  for (const cells of [[null], [cell(-1, 0, 'x')], [cell(0, 0, ' ')],
    [cell(0, 0, 'a'), cell(0, 0, 'b')], [cell(0, 0, 'a\0b')], [cell(0, 0, 'a'.repeat(30000))]]) {
    expect(() => importTable(cells)).toThrow()
  }
})
