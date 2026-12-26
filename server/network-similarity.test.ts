import { describe, expect, it } from 'vitest'
import { compareNetworkVectors } from './network-similarity.js'

const focus = {id:'a', model:'model', revision:'1', version:'v1', embedding:[2,0],
  title:'Titel', body:'Inhalt', chunk:'Titel Inhalt'}
const match = {...focus, id:'b', embedding:[4,3]}

describe('network embedding comparison', () => {
  it('ranks normalized vectors and returns no raw text or embedding', () => {
    const result = compareNetworkVectors(focus,[match,focus,{...focus,id:'c',embedding:[3,0]}])
    expect(result).toEqual([{id:'c',version:'v1',similarity:1},{id:'b',version:'v1',similarity:0.8}])
  })
  it('ignores stale, incompatible, invalid and unrelated vectors', () => {
    expect(compareNetworkVectors(focus,[
      {...match,body:'Änderung'}, {...match,revision:'2'}, {...match,model:'other'},
      {...match,embedding:[0,0]}, {...match,embedding:[1]}, {...match,embedding:[Infinity,1]},
      {...match,embedding:[0,1]}, {...match,embedding:['1',0]},
    ])).toEqual([])
    expect(compareNetworkVectors({...focus,title:'Neu'},[match])).toEqual([])
  })
})
