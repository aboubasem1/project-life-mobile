import { expect, it } from 'vitest'
import { proposalToKnowledge } from './agents'

const proposal = { id: 'a', title: 'Guide', content: 'Text', createdAt: '', source: '', agent: 'Assistant' }

it('keeps topics separate from access scope', () => {
  expect(proposalToKnowledge(proposal, undefined, 'now', ' UI, UX, UI, ')).toMatchObject({
    topics: ['UI', 'UX'], lifeArea: undefined, id: 'proposal-a',
  })
  expect(proposalToKnowledge(proposal, 'work', 'now')).toMatchObject({ topics: [], lifeArea: 'work' })
})
