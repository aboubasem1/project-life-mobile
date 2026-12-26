import { describe, expect, it } from 'vitest'
import { buildNetwork } from './network'
import { networkMatches, type MatchItem } from './networkMatches'

const note = (id: string, content = '') => ({id, title:id, summary:'', content, tags:[], topics:[], updatedAt:'1'})
const items = [note('a','Kühlung Glas PCM'),note('b','Kuehlung Glas Kartusche'),note('c'),note('d','Kühlung Glas')]
const graph = buildNetwork({items, projects:[],goals:[],decisions:[],
  relations:[{fromKind:'knowledge', toKind:'knowledge', fromId:'d', toId:'a'}]})
const hits = ['c','d','unlisted','a'].map(id => ({id, version:'1', similarity:.8}))

describe('network suggestions', () => {
  it('finds shared text offline without creating an edge', () => {
    const result = networkMatches(graph,items,items[0],[])
    expect(result.map(r => r.node.id)).toEqual(['b'])
    expect(graph.edges).toHaveLength(1)
  })
  it('ranks matches across topics and filters links, self and unknown ids', () => {
    const result = networkMatches(graph,items,items[0],hits)
    expect(result.map(r => r.node.id)).toEqual(['c','b'])
  })
  it('ignores outdated vectors and only uses local text for private notes', () => {
    const privateNote: MatchItem = {...items[0], privacy:'private'}
    expect(networkMatches(graph,items,privateNote,hits).map(r => r.node.id)).toEqual(['b'])
    expect(networkMatches(graph,items,items[0],hits.map(h => ({...h,version:'0'}))).map(r => r.node.id)).toEqual(['b'])
    expect(networkMatches(graph,items.map(i => ({...i,privacy:'private'})),items[0],hits).map(r => r.node.id)).toEqual(['b'])
  })
})
