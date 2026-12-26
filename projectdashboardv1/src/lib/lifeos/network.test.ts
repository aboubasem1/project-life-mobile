import { describe, expect, it } from 'vitest'
import { buildNetwork, type NetworkInput } from './network'

const note = (id: string, topics: string[] = [], tags: string[] = []) => ({ id, title: id, topics, tags })
const data: NetworkInput = {
  items: [note('a',['Kühlung', 'Kühlung']), note('b', [], ['#kühlung']), note('c', [], ['import:reel'])],
  projects: [{ id:'a', title:'Projekt' }], goals: [], decisions: [],
  relations: [{ fromKind:'project', fromId:'a', toKind:'knowledge', toId:'a' }],
}

describe('Wissensnetz', () => {
  it('groups normalized labels without fabricating relationships', () => {
    const graph = buildNetwork(data)
    expect(graph.groups.map(([,g]) => g.members.length)).toEqual([3,1])
    expect(graph.nodes.get('knowledge:b')?.group).toBe('topic:kühlung')
    expect(graph.nodes.get('knowledge:c')?.group).toBe('single')
    expect(graph.edges).toHaveLength(1)
    expect(graph.nodes.get('project:a')?.group).toBe('topic:kühlung')
    expect(graph.labels.has('import:reel')).toBe(false)
  })
  it('respects filtered or deleted endpoints, including connected projects', () => {
    const graph = buildNetwork({...data, items:[data.items[1]]})
    expect([...graph.nodes.keys()]).toEqual(['knowledge:b'])
    expect(graph.edges).toHaveLength(0)
    expect(buildNetwork({...data, items:[]}).groups).toHaveLength(0)
  })
  it('keeps roles and direction, excludes loops and exact duplicates', () => {
    const edge = data.relations[0]
    const graph = buildNetwork({...data, items:[note('a')], relations:[
      edge, edge, {...edge,role:'supports'}, {...edge,fromKind:'knowledge'},
    ]})
    expect(graph.groups[0][1].name).toBe('Projekt')
    expect(graph.edges.map(e => e.role)).toEqual(['related_to','supports'])
    expect(graph.edges[0].from.key).toBe('project:a')
  })
  it('uses the entire library without quadratic topic edges', () => {
    const items = Array.from({length: 1000}, (_,i) => note(String(i), ['Forschung']))
    const graph = buildNetwork({...data, items})
    expect(graph.groups[0][1].members).toHaveLength(1000)
    expect(graph.edges).toHaveLength(0)
  })
})
