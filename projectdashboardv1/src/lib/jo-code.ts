/** Coding jobs of YO, see server/jo-code.ts. */
import { callJo, type JoState } from './jo-chat'

export type JoCodeFile = { path: string; added: number; removed: number; critical: boolean }
export type JoCodeJob = {
  state: 'queued' | 'running' | 'done' | 'failed' | 'stopped' | 'publishing' | 'published' | 'discarded'
  agent: string | null; step: string; note: string; files: JoCodeFile[]; hash: string | null; prUrl: string | null; startedAt: string
}
export const AGENT_NAMES: Record<string, string> = { claude: 'Claude', codex: 'Codex' }

export const isCodeActive = (job?: JoCodeJob) => job?.state === 'queued' || job?.state === 'running' || job?.state === 'publishing'

const inChat = (chatId?: string) => chatId ? `?chat=${encodeURIComponent(chatId)}` : ''
const isState = (value: unknown): value is JoState => Array.isArray((value as JoState | null)?.turns)
export const startCode = (question: string, chatId: string, continueOf?: string) =>
  callJo<JoState>('/code/start', 'POST', { id: crypto.randomUUID(), question, chatId, continueOf }, isState)
export const codeAction = (action: 'stop' | 'discard' | 'publish', id: string, chatId?: string, hash?: string) =>
  callJo<JoState>(`/code/${action}${inChat(chatId)}`, 'POST', { id, hash }, isState)

type Diff = { hash: string | null; diff: string; cut: boolean }
export const loadCodeDiff = (id: string) => callJo<Diff>('/code/diff', 'POST', { id }, (value): value is Diff => typeof (value as Diff | null)?.diff === 'string')

/** Lines of a git diff with their meaning. Only the class differs, the text stays as it is. */
export type DiffLine = { kind: 'file' | 'hunk' | 'added' | 'removed' | 'same'; text: string }
export function diffLines(diff: string): DiffLine[] {
  let head = false
  return diff.replace(/\n$/, '').split('\n').flatMap((text): DiffLine[] => {
    if (text.startsWith('diff --git ')) { head = true; return [{ kind: 'file', text: text.replace(/^diff --git a\/.* b\//, '') }] }
    if (text.startsWith('@@')) { head = false; return [{ kind: 'hunk', text }] }
    if (head) return /^(new|deleted) file|^GIT binary|^Binary/.test(text) ? [{ kind: 'hunk', text: text.startsWith('new') ? 'Neue Datei' : text.startsWith('deleted') ? 'Gelöschte Datei' : 'Keine Textdatei' }] : []
    return [{ kind: text.startsWith('+') ? 'added' : text.startsWith('-') ? 'removed' : 'same', text }]
  })
}
