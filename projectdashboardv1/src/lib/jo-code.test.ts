import { describe, expect, it } from 'vitest'
import { diffLines, isCodeActive, type JoCodeJob } from './jo-code'

describe('YO coding jobs', () => {
  it('reads a git diff', () => {
    const diff = 'diff --git a/src/a.ts b/src/a.ts\nindex 1..2 100644\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,2 +1,2 @@\n same\n-old\n+new\n--- kept\ndiff --git a/n b/n\nnew file mode 100644\n@@ -0,0 +1 @@\n+x\n'
    expect(diffLines(diff).map(line => [line.kind, line.text])).toEqual([
      ['file', 'src/a.ts'], ['hunk', '@@ -1,2 +1,2 @@'], ['same', ' same'], ['removed', '-old'], ['added', '+new'], ['removed', '--- kept'],
      ['file', 'n'], ['hunk', 'Neue Datei'], ['hunk', '@@ -0,0 +1 @@'], ['added', '+x'],
    ])
  })
  it('knows when to look again', () => {
    expect(['queued', 'running', 'publishing', 'done', 'published'].map(state => isCodeActive({ state } as JoCodeJob))).toEqual([true, true, true, false, false])
    expect(isCodeActive()).toBe(false)
  })
})
