import { test, expect } from 'vitest'
import { readDocumentText, reviewDocument } from './documentReview'

test('German dates must be valid and linked to a deadline phrase', () => {
  const result = reviewDocument('Rechnung vom 20.12.2026\nZahlbar bis 29.02.2027\nFällig am 3.1.2027\n1.234,56 € und 1.234,56 €')
  expect(result).toEqual({ kind: 'Rechnung', dates: ['2027-01-03'], amounts: ['1.234,56 €'] })
})
test('plain text, markdown and Docling text blocks only', () => {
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