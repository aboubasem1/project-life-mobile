import { expect, it } from 'vitest'
import { criteria, reviewIdea, type IdeaReview } from './ideaReview'

function complete(n: number): IdeaReview {
  return { ...Object.fromEntries(criteria.map(([key]) => [key, n])), future: 'yes', feedback: 'yes', learning: 'Test' }
}

it('keeps missing and invalid answers distinct from zero', () => {
  expect(reviewIdea().score).toBeNull()
  for (const problem of [undefined, -1, 6, 1.5, NaN]) {
    expect(reviewIdea({ ...complete(5), problem }).score).toBeNull()
  }
  expect(reviewIdea(complete(0))).toMatchObject({ score: 0, priority: 'P3' })
})

it('weights all seven criteria and checks priority boundaries', () => {
  expect(reviewIdea(complete(5)).score).toBe(100)
  expect(reviewIdea({ ...complete(5), problem: 0 }).score).toBe(75)
  expect(reviewIdea(complete(4)).priority).toBe('P1')
  expect(reviewIdea(complete(3)).priority).toBe('P2')
  expect(reviewIdea({ ...complete(3), speed: 2 }).priority).toBe('P3')
})

it('requires all checks and two yes answers for P1', () => {
  expect(reviewIdea({ ...complete(5), learning: '  ' }).priority).toBeNull()
  expect(reviewIdea({ ...complete(5), feedback: undefined }).priority).toBeNull()
  expect(reviewIdea({ ...complete(5), feedback: 'no' }).priority).toBe('P2')
  expect(reviewIdea({ ...complete(5), future: 'no' }).priority).toBe('P2')
})
