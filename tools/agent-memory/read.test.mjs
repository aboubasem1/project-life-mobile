import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import test from 'node:test'
import { context } from './read.mjs'

for (const scope of ['lifeos','ovh','reels']) {
  test(scope, () => {
    const records = context(scope)
    for (const r of records) {
      assert.equal(r.scope,scope)
      assert.match(r.date,/^\d{4}-\d{2}-\d{2}$/)
      assert.ok(r.summary && r.next && r.kind)
      assert.match(r.source,/^(?:[\w-]+\/)*[\w-]+\.md$/)
      assert.ok(statSync(new URL('../../'+r.source,import.meta.url)).isFile())
    }
  })
}
test('no fallback to other scopes', () => assert.throws(() => context('unknown')))
