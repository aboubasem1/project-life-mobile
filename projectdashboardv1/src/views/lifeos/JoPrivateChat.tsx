import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowUp, LockKeyhole, Trash2, X } from 'lucide-react'
import { askPrivateVenice, localPrivateAnswer, type PrivateResult } from '../../lib/jo-private'
import { formatEur } from '../../lib/jo-chat'

type PrivateTurn = { id: number; question: string; result: PrivateResult }

export function JoPrivateChat({ knowledge, onExit, onClose }: { knowledge: unknown; onExit: () => void; onClose: () => void }) {
  const titleId = useId()
  const ref = useRef<HTMLTextAreaElement>(null)
  const sequence = useRef(0)
  const [question, setQuestion] = useState('')
  const [turns, setTurns] = useState<PrivateTurn[]>([])
  const [external, setExternal] = useState(false)
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const [error, setError] = useState('')
  const send = async () => {
    const text = question.trim()
    if (!text || sending.current) return
    sending.current = true
    const useExternal = external
    setExternal(false)
    setQuestion('')
    setError('')
    setBusy(true)
    try {
      const result = useExternal ? await askPrivateVenice(text) : localPrivateAnswer(knowledge, text)
      const id = ++sequence.current
      setTurns(old => [...old.slice(-9), { id, question: text, result }])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Anfrage fehlgeschlagen.')
      // Do not automatically retry or switch providers.
    } finally {
      sending.current = false
      setBusy(false)
      ref.current?.focus()
    }
  }
  const keyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    void send()
  }
  return (
    <section className="capture-sheet jo-chat" role="dialog" aria-modal="true" aria-labelledby={titleId} onPointerDown={event => event.stopPropagation()}>
      <div className="capture-sheet__chrome">
        <button type="button" className="icon-button" disabled={busy} onClick={() => { setTurns([]); setQuestion(''); setExternal(false); setError('') }} aria-label="Temporären Verlauf leeren"><Trash2 size={17} /></button>
        <h2 id={titleId}><LockKeyhole size={15} aria-hidden /> Inkognito</h2>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Schließen"><X size={18}/></button>
      </div>
      <label className="jo-chat__switch">
        <span><strong>Privacy / Safety aktiv</strong> · Keine Agenten, Sprache oder Speicheraktionen</span>
        <input type="checkbox" role="switch" checked={true} disabled={busy} onChange={onExit}/>
      </label>
      <p className="jo-chat__notice">Lokal: nur Wissen dieses Geräts, keine KI-Anfrage. Temporärer Verlauf verschwindet beim Schließen oder Ausschalten.</p>
      <div className="jo-chat__log" role="log" aria-live="polite">
        {!turns.length && <p className="capture-sheet__hint">Suche nach Wissen, ohne eine Anfrage an den Server zu schicken.</p>}
        {turns.map(turn => <article className="jo-chat__turn" key={turn.id}>
          <p className="jo-chat__question">{turn.question}</p>
          <div className="jo-chat__answer">
            <p>{turn.result.answer}</p>
            {turn.result.sources.length > 0 && <ol>{turn.result.sources.map(source => <li key={source.id}><strong>{source.title}</strong><p>{source.snippet}</p></li>)}</ol>}
            <p className="jo-chat__meta">{turn.result.model ? turn.result.model + ' · ' + formatEur(turn.result.costEur ?? 0) : 'Gerätelokal · 0 €'}</p>
          </div>
        </article>)}
        {busy && <p className="capture-sheet__hint">Venice antwortet …</p>}
      </div>
      {error && <p className="capture-sheet__error" role="alert">{error}</p>}
      <label className="jo-chat__switch">
        <span><strong>Venice für diese Frage</strong> · {external ? 'Fragetext geht an Venice, keine Einträge oder Verlauf. Kostenmetadaten bleiben. Keine vertraulichen Angaben.' : 'Optional extern · separater Fragetext'}</span>
        <input type="checkbox" role="switch" checked={external} disabled={busy} onChange={event => setExternal(event.target.checked)}/>
      </label>
      <div className="jo-chat__composer">
        <textarea ref={ref} rows={1} maxLength={2000} value={question} onChange={event => setQuestion(event.target.value)} onKeyDown={keyDown} autoComplete="off" autoCorrect="off" spellCheck={false} placeholder={external ? 'Allgemeine Frage an Venice …' : 'Lokal suchen …'} aria-label="Inkognito-Frage"/>
        <button type="button" className="icon-button jo-chat__send" onClick={() => void send()} disabled={!question.trim() || busy} aria-label={external ? 'An Venice senden' : 'Lokal suchen'}><ArrowUp size={18}/></button>
      </div>
    </section>
  )
}
