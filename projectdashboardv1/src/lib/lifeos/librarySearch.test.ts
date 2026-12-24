import { expect, test } from 'vitest'
import { rankKnowledge, searchLibrary } from './knowledgeRank'

const docs = Array.from({ length: 45 }, (_, i) => ({
  id: String(i), title: 'Resin ' + i, content: 'Werkstatt', summary: '', topics: [],
  tags: i === 44 ? ['Labor', '#CoolPod'] : [], source: '', updatedAt: '2026-12-24',
}))

test('library retains matches past page one while Jo stays bounded', () => {
  expect(rankKnowledge(docs, 'Resin')).toHaveLength(20)
  expect(searchLibrary(docs, 'Resin')).toHaveLength(45)
  expect(searchLibrary(docs, 'resin #labor')).toEqual([docs[44]])
})
test('tag filters are exact and combine with ordinary terms', () => {
  for (const q of ['Labor', '#labor', '#Labor #coolpod', 'CoolPod']) {
    expect(searchLibrary(docs, q)).toEqual([docs[44]])
  }
  for (const q of ['#lab', '#', '#Labor unbekannt', '#Labor #fehlt']) {
    expect(searchLibrary(docs, q)).toEqual([])
  }
})
test('two-character terms match whole tokens without substring noise', () => {
  const rows = [{ ...docs[0], title: 'KI und 3D-Druck' }, { ...docs[1], title: 'Kiste 3Druck' }]
  for (const q of ['ki', '3D']) expect(searchLibrary(rows, q)).toEqual([rows[0]])
  expect(searchLibrary(rows, 'im')).toEqual([])
  expect(searchLibrary(rows, '')).toEqual(rows)
})
