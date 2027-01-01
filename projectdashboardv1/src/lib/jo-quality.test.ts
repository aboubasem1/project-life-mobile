import { it, expect } from 'vitest'
import { evaluate, type Feedback } from './jo-quality'

it('counts rated model replies only and suggests a review after three matching errors', () => {
  const rows = ['a','b','c','d','e'].map(id => ({
    id, model:'one', route:'free', question:'Idee: privat', status:'done', costEur:0.25
  }))
  const votes: Feedback = {a:'Passt',b:'Beleg fehlt',c:'Beleg fehlt',d:'Beleg fehlt'}
  const result = evaluate(rows, votes)
  expect(result.models).toEqual([{name:'one',accepted:1,reviewed:4,cost:1}])
  expect(result.suggestions).toHaveLength(1)
  expect(result.suggestions[0]).not.toContain('privat')
  rows[3].route = 'sources'
  expect(evaluate(rows,votes).suggestions).toHaveLength(0)
  expect(evaluate(rows,{}).models).toHaveLength(0)
})
