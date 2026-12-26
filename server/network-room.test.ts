import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SyncRoom } from './sync-store.js'
import { similarKnowledge } from './network-similarity.js'

const query = vi.hoisted(() => vi.fn())
vi.mock('./database.js', () => ({databaseConfigured: () => true, databaseQuery: query}))

const note = (id: string) => ({ id, title: 'T', updatedAt: 'v1' })
const room: SyncRoom = {
  roomId:'room', deviceTokens:[], pairCode:null, pairCodeExpiresAt:null, createdAt:'', updatedAt:'',
  snapshot:{revision:1, updatedAt:'', entries:[],lifeOs:{knowledge:[
    note('a'), note('b'), note('old'), {...note('secret'),privacy:'private'},
  ]}},
}
const vector = (id: string) => ({id, title:'T', body:'Test', chunk:'T Test',version:'v1',
  embedding:[1,0],model:'M',revision:'1'})

describe('room-scoped network lookup', () => {
  beforeEach(() => { query.mockReset() })
  it('does not query private, missing or out-of-date sources', async () => {
    expect(await similarKnowledge(room,'secret','v1')).toEqual([])
    expect(await similarKnowledge(room,'absent','v1')).toEqual([])
    expect(await similarKnowledge(room,'a','v2')).toEqual([])
    expect(query).not.toHaveBeenCalled()
  })
  it('limits both reads to this room and drops private, removed and stale results', async () => {
    query.mockResolvedValueOnce({rows:[vector('a')]}).mockResolvedValueOnce({rows:[
      vector('b'),vector('secret'),vector('absent'),{...vector('old'),version:'v0'},
    ]})
    expect(await similarKnowledge(room,'a','v1')).toEqual([{id:'b',version:'v1',similarity:1}])
    for (const [sql,args] of query.mock.calls) {
      expect(sql).toContain('c.room_id = $1')
      expect(args[0]).toBe('room')
    }
    expect(query.mock.calls[1][1][4]).not.toContain('secret')
  })
})
