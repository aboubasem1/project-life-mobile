import { describe, expect, it } from 'vitest'
import { groupChats } from './jo-chat'
import { parseBlocks, parseInline } from './jo-format'

describe('YO answer formatting', () => {
  it('reads paragraphs, lists, headings and code', () => {
    expect(parseBlocks('# Titel\nErste Zeile\nzweite\n\n- a\n\n- b\n1. eins\n2) zwei\n```ts\nconst a = 1\n\n- kein Punkt\n```\nEnde')).toEqual([
      { type: 'heading', text: 'Titel' }, { type: 'text', text: 'Erste Zeile\nzweite' },
      { type: 'list', ordered: false, start: 1, items: ['a', 'b'] }, { type: 'list', ordered: true, start: 1, items: ['eins', 'zwei'] },
      { type: 'code', text: 'const a = 1\n\n- kein Punkt' }, { type: 'text', text: 'Ende' },
    ])
  })
  it('keeps the text between two lists apart and survives an open code block', () => {
    expect(parseBlocks('- a\nText\n- b').map(block => block.type)).toEqual(['list', 'text', 'list'])
    expect(parseBlocks('```\nx')).toEqual([{ type: 'code', text: 'x' }])
    expect(parseBlocks('')).toEqual([])
  })
  it('leaves HTML and dates as plain text', () => {
    expect(parseBlocks('<img src=x onerror=alert(1)>')).toEqual([{ type: 'text', text: '<img src=x onerror=alert(1)>' }])
    expect(parseBlocks('2026 war gut')).toEqual([{ type: 'text', text: '2026 war gut' }])
  })
  it('marks bold text and code, and nothing else', () => {
    expect(parseInline('a **b** `c` 2 * 3 * 4 [1]')).toEqual([
      { type: 'text', text: 'a ' }, { type: 'bold', text: 'b' }, { type: 'text', text: ' ' }, { type: 'code', text: 'c' }, { type: 'text', text: ' 2 * 3 * 4 [1]' },
    ])
  })
})

describe('YO chat history', () => {
  it('groups chats by local day, newest first', () => {
    const now = new Date(2027, 0, 1, 0, 30)
    const chat = (id: string, date: Date) => ({ id, title: id, updatedAt: date.toISOString(), private: false, pending: false })
    const groups = groupChats([
      chat('old', new Date(2026, 11, 1)), chat('yesterday', new Date(2026, 11, 31, 23, 59)),
      chat('first', new Date(2027, 0, 1, 0, 1)), chat('second', new Date(2027, 0, 1, 0, 20)), chat('week', new Date(2026, 11, 26)),
    ], now)
    expect(groups.map(group => [group.label, group.chats.map(item => item.id)])).toEqual([
      ['Heute', ['second', 'first']], ['Gestern', ['yesterday']], ['Letzte 7 Tage', ['week']], ['Älter', ['old']],
    ])
  })
})
