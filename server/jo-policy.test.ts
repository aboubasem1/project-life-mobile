import { describe, expect, it } from 'vitest'
import type { KnowledgeDoc } from '../projectdashboardv1/src/lib/lifeos/knowledgeRank.ts'
import { documentsFromLifeOs } from '../projectdashboardv1/src/lib/lifeos/knowledgeRank.ts'
import { exportMemory, readMemory } from '../projectdashboardv1/src/lib/lifeos/memory.ts'
import { normalizeKnowledge } from '../projectdashboardv1/src/lib/lifeos/store.ts'
import { chooseRoute, isPrivateDoc, isPrivateText, selectContext } from './jo-policy.ts'

function doc(patch: Partial<KnowledgeDoc>): KnowledgeDoc {
  return { id: 'a', title: 'Titel', summary: '', content: '', topics: [], tags: [], source: '', lifeArea: 'work', updatedAt: '2026-12-26', ...patch }
}

describe('private texts', () => {
  it.each([
    'Wie viel Schulden habe ich?', 'Welche Medikamente nehme ich?', 'Was steht in meinem Tagebuch?',
    'Wie hoch ist mein Gehalt?', 'Was sagte der Arzt?', 'Meine Freundin hat Geburtstag', 'Mein Passwort für den Router',
    'Blutwerte vom März', 'IBAN DE89 3704 0044 0532 0130 00', 'schreib an max@example.org', 'Ruf +49 171 2345678 an',
  ])('%s', text => expect(isPrivateText(text)).toBe(true))
  it.each(['Was wissen wir über das Kühlkonzept?', 'Erkläre mir Beat Sync', 'Welche Projekte laufen 2026?', 'Kindle am 26.12.2026 kaufen', 'Artikelnummer 4006381333931'])(
    'keeps ordinary: %s', text => expect(isPrivateText(text)).toBe(false))
})

describe('private entries', () => {
  it('locks health, relationships, finance and entries without an area', () => {
    expect(isPrivateDoc(doc({ lifeArea: 'health' }))).toBe(true)
    expect(isPrivateDoc(doc({ lifeArea: 'relationships' }))).toBe(true)
    expect(isPrivateDoc(doc({ lifeArea: undefined }))).toBe(true)
    expect(isPrivateDoc(doc({ topics: ['Finanzen'] }))).toBe(true)
    expect(isPrivateDoc(doc({ tags: ['privat'] }))).toBe(true)
    expect(isPrivateDoc(doc({ content: 'Mein Gehalt steigt' }))).toBe(true)
    expect(isPrivateDoc(doc({}))).toBe(false)
  })
  it('follows the explicit choice', () => {
    expect(isPrivateDoc(doc({ lifeArea: 'health', privacy: 'shareable' }))).toBe(false)
    expect(isPrivateDoc(doc({ privacy: 'private' }))).toBe(true)
  })
  it('keeps the choice through store, sync document and memory backup', async () => {
    const item = normalizeKnowledge({ id: 'k', title: 'T', privacy: 'private' })!
    expect(item.privacy).toBe('private')
    expect(normalizeKnowledge({ id: 'k', title: 'T', privacy: 'x' })!.privacy).toBeUndefined()
    expect(documentsFromLifeOs({ knowledge: [item] })[0].privacy).toBe('private')
    expect((await readMemory((await exportMemory(item)).text)).privacy).toBe('private')
  })
})

describe('context', () => {
  const cooling = doc({ id: 'cool', title: 'Kühlkonzept', summary: 'Sechs Stunden unter 8 Grad' })
  const body = doc({ id: 'body', title: 'Schlafprotokoll', content: 'Kühlkonzept erwähnt', lifeArea: 'health' })
  it('drops a weak private match and stays shareable', () => {
    const result = selectContext([cooling, body], 'Was wissen wir über das Kühlkonzept?', false)
    expect(result.private).toBe(false)
    expect(result.shareable.map(item => item.id)).toEqual(['cool'])
    expect(result.hits.map(item => item.id)).toEqual(['cool'])
  })
  it('is private when a private entry matches best', () => {
    const result = selectContext([cooling, body], 'Schlafprotokoll zeigen', false)
    expect(result.private).toBe(true)
    expect(result.hits.map(item => item.id)).toContain('body')
  })
  it('inherits privacy for a follow-up without its own shareable match', () => {
    expect(selectContext([cooling], 'Und wie war das davor?', true).private).toBe(true)
    expect(selectContext([cooling], 'Und wie war das davor?', false).private).toBe(false)
    expect(selectContext([cooling], 'Was ist mit dem Kühlkonzept?', true).private).toBe(false)
  })
})

describe('route', () => {
  it('never sends private questions to a free model', () => {
    for (const lookup of [true, false]) for (const hits of [0, 3]) {
      expect(chooseRoute({ private: true, freeReady: true, lookup, hits })).toBe('sources')
    }
  })
  it('uses the free model unless a lookup already has a match', () => {
    expect(chooseRoute({ private: false, freeReady: true, lookup: false, hits: 2 })).toBe('free')
    expect(chooseRoute({ private: false, freeReady: true, lookup: true, hits: 2 })).toBe('sources')
    expect(chooseRoute({ private: false, freeReady: true, lookup: true, hits: 0 })).toBe('free')
    expect(chooseRoute({ private: false, freeReady: false, lookup: false, hits: 2 })).toBe('sources')
  })
})
