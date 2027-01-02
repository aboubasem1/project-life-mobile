/** Small, safe subset of Markdown for answers. The result is data for React, never HTML. */
export type JoBlock =
  | { type: 'text'; text: string }
  | { type: 'heading'; text: string }
  | { type: 'code'; text: string }
  | { type: 'list'; ordered: boolean; start: number; items: string[] }
export type JoInline = { type: 'text' | 'bold' | 'code'; text: string }

const BULLET = /^\s*[-*•]\s+(.*)$/
const NUMBER = /^\s*(\d{1,3})[.)]\s+(.*)$/

export function parseBlocks(raw: string): JoBlock[] {
  const blocks: JoBlock[] = []
  const lines = raw.replace(/\r\n?/g, '\n').split('\n')
  let text: string[] = []
  const flush = () => {
    const joined = text.join('\n').trim()
    if (joined) blocks.push({ type: 'text', text: joined })
    text = []
  }
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (line.trimStart().startsWith('```')) {
      flush()
      const code: string[] = []
      while (++index < lines.length && !lines[index].trimStart().startsWith('```')) code.push(lines[index])
      blocks.push({ type: 'code', text: code.join('\n') })
      continue
    }
    const heading = /^#{1,6}\s+(.+)$/.exec(line)
    const number = NUMBER.exec(line)
    const item = BULLET.exec(line)?.[1] ?? number?.[2]
    if (heading) {
      flush()
      blocks.push({ type: 'heading', text: heading[1].trim() })
    } else if (item !== undefined) {
      // A list goes on after a blank line, as models often leave one between items.
      const open = text.some(part => part.trim()) ? undefined : blocks.at(-1)
      flush()
      if (open?.type === 'list' && open.ordered === Boolean(number)) open.items.push(item.trim())
      else blocks.push({ type: 'list', ordered: Boolean(number), start: number ? Number(number[1]) : 1, items: [item.trim()] })
    } else if (!line.trim()) flush()
    else text.push(line)
  }
  flush()
  return blocks
}

export function parseInline(text: string): JoInline[] {
  return text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/).filter(Boolean).map((part): JoInline =>
    /^\*\*[^*]+\*\*$/.test(part) ? { type: 'bold', text: part.slice(2, -2) }
      : /^`[^`]+`$/.test(part) ? { type: 'code', text: part.slice(1, -1) }
        : { type: 'text', text: part })
}
