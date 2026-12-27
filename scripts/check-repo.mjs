// Keeps the repository easy to navigate. Run: node scripts/check-repo.mjs [--update]
// 1. No code file grows beyond its limit. Files over LIMIT are listed in size-budget.json and may only shrink.
// 2. Paths named in the guides and docs exist, and docs/README.md lists every document.
// 3. Every skill in .agents/skills is linked in .claude/skills, where Claude Code looks for skills.
// --update lowers the limits after a file became smaller. It never raises one.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const LIMIT = 1000
const budgetFile = 'scripts/size-budget.json'
process.chdir(join(import.meta.dirname, '..'))

const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .split('\0').filter((file) => file && existsSync(file))
const read = (file) => readFileSync(file, 'utf8')
const problems = []
const ignored = (path) => spawnSync('git', ['check-ignore', '-q', path]).status === 0 // for example local data

const budget = JSON.parse(read(budgetFile))
const next = {}
for (const file of files.filter((name) => /\.(tsx?|css|mjs|py)$/.test(name))) {
  const lines = read(file).split('\n').length - 1
  const allowed = budget[file] ?? LIMIT
  if (lines > allowed) problems.push(`${file}: ${lines} lines, limit ${allowed}. Put new code into its own file.`)
  if (file in budget && lines > LIMIT) next[file] = Math.min(lines, allowed)
}
if (process.argv.includes('--update')) writeFileSync(budgetFile, `${JSON.stringify(next, null, 2)}\n`)

const docs = files.filter((name) => name.startsWith('docs/') && name.endsWith('.md'))
const guides = ['AGENTS.md', 'README.md', 'projectdashboardv1/README.md', 'projectdashboardv1/SYNC.md',
  '.agents/skills/lifeos-design/SKILL.md', '.agents/skills/design-check/SKILL.md', ...docs]
const roots = /^(projectdashboardv1|server|api|docs|infrastructure|scripts|tools|\.github|\.agents|\.cursor)\//
for (const guide of guides) {
  const text = read(guide)
  for (const [, target] of text.matchAll(/\]\((?!https?:|mailto:|#)([^)#\s]+)[^)]*\)/g)) {
    if (!existsSync(join(dirname(guide), target))) problems.push(`${guide}: link target ${target} does not exist`)
  }
  for (const [, path] of text.matchAll(/`([^`\s*<>{}]+)`/g)) {
    if (roots.test(path) && !existsSync(path) && !existsSync(join(dirname(guide), path)) && !ignored(path)) problems.push(`${guide}: path ${path} does not exist`)
  }
}
const index = read('docs/README.md')
for (const doc of docs) {
  if (doc !== 'docs/README.md' && !index.includes(`](${doc.slice(5)})`)) problems.push(`docs/README.md: ${doc} is not listed`)
}

for (const skill of new Set(files.flatMap((name) => name.match(/^\.agents\/skills\/([^/]+)\/SKILL\.md$/)?.[1] ?? []))) {
  if (!existsSync(`.claude/skills/${skill}/SKILL.md`)) {
    problems.push(`Skill ${skill} is not linked: ln -s ../../.agents/skills/${skill} .claude/skills/${skill}`)
  }
}

if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log('Repository check passed.')
