import { useEffect, useRef, useState } from 'react'
import { ExternalLink, Sparkles } from 'lucide-react'
import { AGENT_NAMES, diffLines, isCodeActive, loadCodeDiff, type JoCodeJob } from '../../lib/jo-code'
import { JoAnswerText } from './JoAnswerText'

const FILES_SHOWN = 6

/** One coding job below its message: state, result, and the owner's decision. Nothing is published without the second press. */
export function JoCodeCard({ id, job, answer, disabled, onAction, onImprove }: {
  id: string
  job: JoCodeJob
  answer: string
  disabled: boolean
  onAction: (action: 'stop' | 'discard' | 'publish', hash?: string) => void
  onImprove: () => void
}) {
  const [confirm, setConfirm] = useState<'' | 'publish' | 'discard'>('')
  const [diff, setDiff] = useState<{ text: string; cut: boolean } | null>(null)
  const [problem, setProblem] = useState('')
  const confirmRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => { if (confirm) confirmRef.current?.scrollIntoView({ block: 'nearest' }) }, [confirm])
  const agent = job.agent ? AGENT_NAMES[job.agent] ?? job.agent : ''
  const critical = job.files.filter(file => file.critical)
  const changed = job.state === 'done' && job.files.length > 0
  const press = (action: 'discard' | 'publish') => { setConfirm(''); onAction(action, job.hash ?? undefined) }

  const openDiff = (open: boolean) => {
    if (!open || diff) return
    setProblem('')
    loadCodeDiff(id).then(next => {
      // The list and the text must be the same change, otherwise the yes would be for something else.
      if (next.hash !== job.hash) setProblem('Die Änderung ist nicht mehr dieselbe. Öffne den Chat neu.')
      else setDiff({ text: next.diff, cut: next.cut })
    }).catch((reason: Error) => setProblem(reason.message))
  }

  return (
    <div className="jo-code">
      <p className="jo-code__state" role="status">
        {isCodeActive(job) && <Sparkles size={14} className="capture-sheet__spin" aria-hidden />}
        <strong>{{
          queued: 'Wartet', running: 'Läuft', done: changed ? 'Fertig, wartet auf dein OK' : 'Fertig, nichts geändert', failed: 'Nicht geschafft', stopped: 'Gestoppt',
          publishing: 'Wird veröffentlicht', published: 'Auf GitHub, noch nicht live', discarded: 'Verworfen',
        }[job.state]}</strong>
        {[agent, job.step].filter(Boolean).map(text => <span key={text}> · {text}</span>)}
      </p>
      {job.note && <p className="jo-chat__notice">{job.note}</p>}
      {answer && <JoAnswerText text={answer} />}

      {job.files.length > 0 && job.state !== 'discarded' && (
        <ul className="jo-code__files" aria-label="Geänderte Dateien">
          {[...critical, ...job.files.filter(file => !file.critical)].slice(0, FILES_SHOWN).map(file => (
            <li key={file.path} className={file.critical ? 'is-critical' : undefined}>
              <span>{file.critical && <b>Kritisch </b>}{file.path}</span><small>+{file.added} −{file.removed}</small>
            </li>
          ))}
          {job.files.length > FILES_SHOWN && <li>{job.files.length - FILES_SHOWN} weitere Dateien</li>}
        </ul>
      )}
      {changed && (
        <details className="jo-chat__sources" onToggle={event => openDiff(event.currentTarget.open)}>
          <summary>Änderungen ansehen</summary>
          {problem ? <p className="jo-chat__notice" role="alert">{problem}</p> : !diff ? <p className="capture-sheet__hint">Lädt…</p> : (
            <>
              <pre className="jo-code__diff" tabIndex={0}>{diffLines(diff.text).map((line, index) => <span key={index} className={line.kind}>{line.text + '\n'}</span>)}</pre>
              {diff.cut && <p className="jo-chat__notice">Gekürzt. Die ganze Änderung siehst du nach dem Veröffentlichen auf GitHub.</p>}
            </>
          )}
        </details>
      )}

      {confirm ? (
        <div ref={confirmRef} className="jo-chat__confirm">
          <p>{confirm === 'discard' ? 'Die Änderung wird gelöscht und lässt sich nicht zurückholen.'
            : `Die Änderung wird öffentlich auf GitHub sichtbar. Live geht sie erst, wenn du sie dort zusammenführst.${critical.length ? ` Sie betrifft ${critical.length === 1 ? 'eine kritische Datei' : `${critical.length} kritische Dateien`}.` : ''}`}</p>
          <button type="button" className="jo-chat__link" onClick={() => setConfirm('')}>Abbrechen</button>
          <button type="button" className="jo-chat__link is-strong" disabled={disabled} onClick={() => press(confirm)}>{confirm === 'publish' ? 'Ja, veröffentlichen' : 'Ja, verwerfen'}</button>
        </div>
      ) : (
        <div className="jo-code__actions">
          {changed && <button type="button" className="jo-code__main" disabled={disabled} onClick={() => setConfirm('publish')}>Veröffentlichen</button>}
          {job.state === 'published' && job.prUrl && <a className="jo-code__main" href={job.prUrl} target="_blank" rel="noopener noreferrer">Auf GitHub öffnen <ExternalLink size={14} aria-hidden /></a>}
          {(job.state === 'queued' || job.state === 'running') && <button type="button" disabled={disabled} onClick={() => onAction('stop')}>Stoppen</button>}
          {(job.state === 'done' || job.state === 'failed' || job.state === 'stopped') && <button type="button" disabled={disabled} onClick={onImprove}>Nachbessern</button>}
          {changed && <button type="button" disabled={disabled} onClick={() => setConfirm('discard')}>Verwerfen</button>}
        </div>
      )}
    </div>
  )
}
