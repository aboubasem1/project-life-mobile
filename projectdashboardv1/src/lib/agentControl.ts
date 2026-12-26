/** OpenCode-Go: hand a small, public brief to the existing delegation workflow (infrastructure/delegate). */

export const OPENCODE_RUNS_URL = 'https://github.com/aboubasem1/project-life-mobile/actions/workflows/ai-change.yml'

/** delegate.sh builds the run id `chg-NAME` and needs 8 to 64 characters of a-z, 0-9 and -. */
const NAME_MIN = 8
const NAME_MAX = 64

export function slugifyRequestName(raw: string, now = new Date()): string {
  const slug = raw.trim().toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  const stamp = `${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
  return `${slug || 'agent'}-${stamp}`.padEnd(NAME_MIN, 'x').slice(0, NAME_MAX)
}

export function buildDelegateCommand(options: { name: string; strong?: boolean; ref?: string }): string {
  const prefix = options.ref ? `REF=${options.ref} ` : ''
  const suffix = options.strong ? ' strong' : ''
  return `${prefix}infrastructure/delegate/delegate.sh start ${options.name} brief.txt${suffix}`
}

/** Short reminder for the owner, mirroring docs/lifeos-agent-handoff.md. */
export const OPENCODE_RULES = [
  'Der Brief ist öffentlich: keine privaten Inhalte, keine Schlüssel.',
  'Ein Thema pro Brief, mit Datei und Funktion, was sich ändert und was gleich bleibt.',
  'Änderungen nur innerhalb von projectdashboardv1/.',
  'Nach dem Lauf mit „delegate.sh result NAME“ prüfen, Diff lesen und mit „git cherry-pick -n“ übernehmen.',
] as const
