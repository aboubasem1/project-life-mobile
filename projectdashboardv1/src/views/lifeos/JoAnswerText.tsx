import { parseBlocks, parseInline } from '../../lib/jo-format'

function Inline({ text }: { text: string }) {
  return <>{parseInline(text).map((part, index) => part.type === 'bold' ? <strong key={index}>{part.text}</strong>
    : part.type === 'code' ? <code key={index}>{part.text}</code> : part.text)}</>
}

/** Model text with light formatting. React escapes everything, so it can never become markup. */
export function JoAnswerText({ text }: { text: string }) {
  return (
    <div className="jo-text">
      {parseBlocks(text).map((block, index) => {
        if (block.type === 'code') return <pre key={index} tabIndex={0}><code>{block.text}</code></pre>
        if (block.type === 'heading') return <h3 key={index}><Inline text={block.text} /></h3>
        if (block.type === 'text') return <p key={index}><Inline text={block.text} /></p>
        const items = block.items.map((item, position) => <li key={position}><Inline text={item} /></li>)
        return block.ordered ? <ol key={index} start={block.start}>{items}</ol> : <ul key={index}>{items}</ul>
      })}
    </div>
  )
}
