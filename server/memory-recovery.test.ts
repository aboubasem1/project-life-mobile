import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

it('round-trips approved Markdown and checks the read-only MCP process before deployment', () => {
  const output = execFileSync(process.execPath, ['--experimental-strip-types', 'tools/memory-check.mjs'], {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    encoding: 'utf8',
    timeout: 15000,
  })
  expect(output).toContain('Memory roundtrip, rejection and MCP stdio checks passed')
}, 20000)
