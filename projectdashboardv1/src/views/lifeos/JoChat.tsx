import { activity, blindReview, detectSkill, modelActivity, skills } from '../../lib/jo-skills'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ArrowUp, Bot, Code2, LockKeyhole, Mic, Sparkles, Trash2, Workflow, X } from 'lucide-react'
import {
  askJo, askJoVenice, askJoAbliteration, askJoPaid, askJoSubscription, clearJo, formatEur, joChatPaired, loadJo, loadJoStyle, routeLabel, saveJoStyle, setJoFreeOnly, type JoState, type JoTurn,
} from '../../lib/jo-chat'
import { CHATGPT_USAGE_URL } from '../../lib/chatgpt'
import { JO_STYLES, isJoStyle } from '../../lib/jo-style'
import { navigateHash, navigateStudiosSection } from '../../lib/routing'
import { JoLearningAnswer } from './JoLearningAnswer'

export function JoTabs({ value, onChange }: { value: 'capture' | 'ask'; onChange: (next: 'capture' | 'ask') => void }) {
  return (
    <div className="jo-tabs" role="group" aria-label="YO">
      <button type="button" aria-pressed={value === 'capture'} onClick={() => onChange('capture')}>Erfassen</button>
      <button type="button" aria-pressed={value === 'ask'} onClick={() => onChange('ask')}>Fragen</button>
    </div>
  )
}

export function JoChat({ externalOnly = false, sendOnce, tabs, question, onQuestion, onVoice, onMemo, onOpenSource, onClose }: {
  externalOnly?: boolean
  sendOnce?: { current: string }
  tabs: ReactNode
  question: string
  onQuestion: (next: string) => void
  onVoice: () => void
  onMemo: (turn: JoTurn) => void
  onOpenSource: (id: string) => void
  onClose: () => void
}) {
  const titleId = useId()
  const dialogRef = useRef<HTMLElement | null>(null)
  const paired = joChatPaired()
  const [style, setStyle] = useState(loadJoStyle)
  const [prior, setPrior] = useState<Set<string> | null>(null)
  const [state, setState] = useState<JoState | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'' | 'ask' | 'paid' | 'setting'>('')
  const [asked, setAsked] = useState('')
  const [confirmPaid, setConfirmPaid] = useState('')
  const [useVenice, setUseVenice] = useState(false)
  const [useAbliteration, setUseAbliteration] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const endRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)

  const stats = activity(state?.turns ?? [])
  const waiting = busy === '' && Boolean(state?.turns.some(turn => turn.status === 'pending'))
  const lastId = state?.turns.at(-1)?.id

  useEffect(() => {
    const previous = document.activeElement
    dialogRef.current?.focus({ preventScroll: true })
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])

  const trapTab = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Tab') return
    const controls = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), textarea:not(:disabled), input:not(:disabled), a[href], select:not(:disabled)',
    ) ?? []).filter(element => element.getClientRects().length > 0)
    const first = controls[0]
    const last = controls.at(-1)
    if (!first || !last) { event.preventDefault(); return }
    const active = document.activeElement
    if (event.shiftKey && (active === first || active === dialogRef.current)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (active === last || active === dialogRef.current)) {
      event.preventDefault()
      first.focus()
    }
  }

  useEffect(() => {
    if (!paired) return
    let active = true
    loadJo().then(next => {
      if (!active) return
      if (externalOnly) setPrior(new Set(next.turns.map(turn => turn.id)))
      setState(next)
    }).catch((reason: Error) => { if (active) setError(reason.message) })
    return () => { active = false }
  }, [paired, externalOnly])

  // An answer can still be running, for example after the app was closed or asked on another device.
  useEffect(() => {
    if (!waiting) return
    const timer = window.setInterval(() => { loadJo().then(setState).catch(() => undefined) }, 3000)
    return () => window.clearInterval(timer)
  }, [waiting])

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [lastId, busy, confirmPaid])

  const run = async (kind: 'ask' | 'paid' | 'setting', action: () => Promise<JoState>): Promise<boolean> => {
    setBusy(kind)
    setError('')
    try {
      setState(await action())
      return true
    } catch (reason) {
      setError((reason as Error).message)
      // The server may have finished although the connection dropped.
      await loadJo().then(setState).catch(() => undefined)
      return false
    } finally {
      setBusy('')
    }
  }

  const externalBlocked = externalOnly && (!state?.venice?.ready || state.freeOnly || !useVenice)
  const send = async () => {
    if (externalBlocked) return
    const text = question.trim()
    if (!text || busy || waiting) return
    setAsked(text)
    onQuestion('')
    if (!await run('ask', () => useVenice ? askJoVenice(text, style) : useAbliteration ? askJoAbliteration(text, style) : askJo(text, false, style))) onQuestion(text)
    setUseVenice(false)
    setUseAbliteration(false)
    setAsked('')
    inputRef.current?.focus()
  }

  // Only an explicit press of Send on Home carries this one-shot intent.
  // Never send a shortcut, a changed draft, or a request queued behind another turn.
  useEffect(() => {
    if (externalOnly || !sendOnce?.current) return
    if (!paired || error || question !== sendOnce.current || busy || waiting) {
      sendOnce.current = ''
      return
    }
    if (!state) return
    sendOnce.current = ''
    void send()
  }, [externalOnly, sendOnce, paired, error, question, busy, waiting, state, send])

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    void send()
  }

  const better = (turn: JoTurn) => {
    if (!state || turn.parentId || turn.route === 'paid' || turn.route === 'subscription' || state.turns.some(item => item.parentId === turn.id)) return null
    if (state.subscription.ready) {
      const askPlan = (allowPrivate: boolean) => void run('paid', () => askJoSubscription(turn.id, allowPrivate, style)).then(ok => { if (ok) setConfirmPaid('') })
      if (confirmPaid !== turn.id) {
        const consent = turn.private && !state.subscription.privateOk
        return (
          <button type="button" className="jo-chat__link" disabled={busy !== ''} onClick={() => consent ? setConfirmPaid(turn.id) : askPlan(false)}>
            {blindReview(turn) ? 'Zweitprüfung mit ChatGPT · nur die Idee' : 'Mit ChatGPT-Abo beantworten'}
          </button>
        )
      }
      return (
        <div className="jo-chat__confirm">
          <p>
            <LockKeyhole size={13} aria-hidden /> Private Fragen, passende Einträge und der Verlauf davor gehen dann an OpenAI, ab jetzt auch automatisch.
            Du kannst das unter Einstellungen → Integrationen zurücknehmen.
          </p>
          <button type="button" className="jo-chat__link" disabled={busy !== ''} onClick={() => setConfirmPaid('')}>Abbrechen</button>
          <button type="button" className="jo-chat__link is-strong" disabled={busy !== ''} onClick={() => askPlan(true)}>
            {busy === 'paid' ? 'Einen Moment…' : 'Erlauben und beantworten'}
          </button>
        </div>
      )
    }
    if (!state.paid.ready) return null
    if (confirmPaid !== turn.id) {
      return <button type="button" className="jo-chat__link" onClick={() => setConfirmPaid(turn.id)}>{blindReview(turn) ? 'Zweitprüfung anfordern' : 'Genauer beantworten'}</button>
    }
    if (state.freeOnly) {
      return (
        <div className="jo-chat__confirm" role="status">
          <p>„Kostenlos“ ist an. Bezahlte Modelle sind gesperrt.</p>
          <button type="button" className="jo-chat__link" onClick={() => setConfirmPaid('')}>Verstanden</button>
        </div>
      )
    }
    return (
      <div className="jo-chat__confirm">
        <p>
          {turn.private && <LockKeyhole size={13} aria-hidden />} {blindReview(turn) ? 'Nur die Idee geht an OpenAI' : 'Frage, passende Einträge und der Verlauf davor gehen an OpenAI'}
          {turn.private ? ', auch private' : ''}. Kosten: {state.paid.maxEur < 0.01 ? '' : 'höchstens '}{formatEur(state.paid.maxEur)}.
        </p>
        <button type="button" className="jo-chat__link" disabled={busy !== ''} onClick={() => setConfirmPaid('')}>Abbrechen</button>
        <button type="button" className="jo-chat__link is-strong" disabled={busy !== ''}
          onClick={() => void run('paid', () => askJoPaid(turn.id, style)).then(ok => { if (ok) setConfirmPaid('') })}>
          {busy === 'paid' ? 'Einen Moment…' : 'Bezahlt beantworten'}
        </button>
      </div>
    )
  }

  return (
    <section ref={dialogRef} tabIndex={-1} onKeyDown={trapTab} className="capture-sheet jo-chat" role="dialog" aria-modal="true" aria-labelledby={titleId} onPointerDown={event => event.stopPropagation()}>
      <div className="capture-sheet__chrome">
        {!externalOnly && state?.turns.length ? (
          <button type="button" className="icon-button" onClick={() => setConfirmClear(true)} aria-label="Verlauf löschen" disabled={busy !== ''}><Trash2 size={17} /></button>
        ) : <span className="capture-sheet__chrome-spacer" />}
        <h2 id={titleId} className="sr-only">YO fragen</h2>
        {tabs}
        <button type="button" className="icon-button" onClick={onClose} aria-label="Schließen"><X size={18} /></button>
      </div>

      <div className="jo-chat__tools">
        <button type="button" onClick={() => { onClose(); navigateHash('integrations') }}><Bot size={16} aria-hidden /> Agenten</button>
        <button type="button" onClick={() => { onClose(); navigateStudiosSection('agents') }}><Workflow size={16} aria-hidden /> Steuerung</button>
        <a href="/developer/" target="_blank" rel="noopener noreferrer"><Code2 size={16} aria-hidden /> Coding</a>
      </div>

      {confirmClear && (
        <div className="jo-chat__confirm" role="alert">
          <p>Verlauf auf allen Geräten löschen?</p>
          <button type="button" className="jo-chat__link" onClick={() => setConfirmClear(false)}>Abbrechen</button>
          <button type="button" className="jo-chat__link is-strong" onClick={() => { setConfirmClear(false); void run('setting', clearJo) }}>Löschen</button>
        </div>
      )}

      {!paired ? (
        <p className="capture-sheet__hint">YO fragt dein Wissen auf dem LifeOS-Server ab. Koppele dieses Gerät zuerst unter Einstellungen → Geräte.</p>
      ) : (
        <>
          <label className="jo-chat__switch">
            <span><strong>Kostenlos</strong> {state?.freeOnly === false
              ? `${state.paid.model} springt ein · ${formatEur(state.paid.monthEur)} von ${formatEur(state.paid.monthLimitEur)} im Monat`
              : 'Bezahlte Modelle gesperrt'}</span>
            <input type="checkbox" role="switch" checked={state?.freeOnly ?? true} disabled={!state || busy !== ''}
              onChange={event => { setConfirmPaid(''); setUseVenice(false); setUseAbliteration(false); void run('setting', () => setJoFreeOnly(event.target.checked)) }} />
          </label>

          {(state?.subscription.connected || state?.subscription.needsLogin) && (
            <p className="jo-chat__plan">
              {state.subscription.needsLogin ? 'ChatGPT-Abo: bitte unter Einstellungen → Integrationen neu anmelden'
                : state.subscription.limited ? 'ChatGPT-Abo: Limit erreicht' : 'ChatGPT-Abo ist verbunden'}
              {state.subscription.connected && <> · <a href={CHATGPT_USAGE_URL} target="_blank" rel="noreferrer">Nutzung verwalten</a></>}
            </p>
          )}

          <div className="jo-chat__log" role="log" aria-live="polite">
            {!externalOnly && <details>
              <summary style={{ minHeight: 44, cursor: 'pointer' }}>Challenger &amp; Skills · {stats.requests} Anfragen</summary>
              <p>Beginne mit „Idee:“ für eine Gegenprüfung. Die Auswahl fügt nur Text ein.</p>
              <label className="jo-chat__style"><span>Skill</span>
                <select value="" disabled={busy !== '' || waiting} style={{ maxWidth: '65%', minHeight: 44 }} onChange={event => {
                  const prefix = event.target.value + ': '
                  if (event.target.value && prefix.length + question.length <= 2000) {
                    onQuestion(prefix + question)
                    inputRef.current?.focus()
                  }
                }}>
                  <option value="">Auswählen</option>
                  {skills.map(item => <option key={item.name} disabled={question.length + item.name.length + 2 > 2000} value={item.name}>{item.name}</option>)}
                </select>
              </label>
              <p className="capture-sheet__hint">Geladener Verlauf · {stats.replies} Modellantworten · {stats.fallback} ohne Modell · {formatEur(stats.cost)} erfasst</p>
              {modelActivity(state?.turns ?? []).map(row => <p className="capture-sheet__hint" key={row.name}>{row.name} · {row.requests} Anfragen · {formatEur(row.cost)}</p>)}
            </details>}
            {!state && !error && <p className="capture-sheet__hint">YO lädt…</p>}
            {!externalOnly && state && !state.turns.length && !asked && (
              <p className="capture-sheet__hint">Frag nach deinem Wissen oder etwas Allgemeines. Private Einträge gehen nie an Gratis-Modelle.</p>
            )}
            {state?.turns.filter(turn => !externalOnly || (prior && !prior.has(turn.id))).map(turn => (
              <article key={turn.id} className="jo-chat__turn">
                <p className="jo-chat__question">{turn.question}</p>
                {detectSkill(turn.question) && <small>Angefordert · {detectSkill(turn.question)?.name}</small>}
                {turn.status === 'pending' ? <p className="capture-sheet__hint">YO denkt nach…</p> : (
                  <div className="jo-chat__answer">
                    {turn.answer && <JoLearningAnswer answer={turn.answer}
                      onPractice={turn.id === lastId && !question && !busy && !waiting && !confirmPaid && !useVenice && !useAbliteration
                        ? draft => {
                            setStyle('interactive')
                            onQuestion(draft)
                            inputRef.current?.focus()
                          }
                        : undefined}
                    />}
                    {turn.sources.length > 0 && (
                      <ol>
                        {turn.sources.map((source, index) => (
                          <li key={source.id}>
                            <button type="button" onClick={() => onOpenSource(source.id)}>
                              <strong>[{index + 1}] {source.title}</strong>
                              {turn.route === 'sources' && source.snippet && <span>{source.snippet}</span>}
                            </button>
                          </li>
                        ))}
                      </ol>
                    )}
                    {turn.notice && <p className="jo-chat__notice">{turn.notice}</p>}
                    <p className="jo-chat__meta">{routeLabel(turn)}</p>
                    {!externalOnly && <div className="jo-chat__actions">
                      {turn.inherited && turn.id === lastId && (
                        <button type="button" className="jo-chat__link" disabled={busy !== ''} onClick={() => void run('ask', () => askJo(turn.question, true, style))}>
                          Neues Thema, nicht privat
                        </button>
                      )}
                      {better(turn)}
                      {turn.route !== 'sources' && <button type="button" className="jo-chat__link" onClick={() => onMemo(turn)}>Merken</button>}
                    </div>}
                  </div>
                )}
              </article>
            ))}
            {asked && (
              <article className="jo-chat__turn">
                <p className="jo-chat__question">{asked}</p>
                <p className="capture-sheet__hint"><Sparkles size={14} className="capture-sheet__spin" aria-hidden /> YO denkt nach…</p>
              </article>
            )}
            <div ref={endRef} />
          </div>

          {error && <p className="capture-sheet__error" role="alert">{error}</p>}
          {externalOnly && externalBlocked && <p role="status">{
            !state?.venice?.ready ? 'Venice ist derzeit nicht verfügbar.' :
              state.freeOnly ? 'Bezahlte Modelle sind gesperrt.' : 'Aktiviere Venice für diese Frage, um extern zu senden.'
          }</p>}
          {state?.venice?.ready && !state.freeOnly && (
            <label className="jo-chat__switch">
              <span><strong>Venice für diese Frage</strong> · {useVenice ? 'Nur Fragetext und Antwortstil, kein LifeOS-Wissen oder Verlauf. Keine vertraulichen Angaben. Bis zu ' + formatEur(state.venice.maxEur) + ' aus dem gemeinsamen Monatsbudget.' : 'Optional: Mistral 5 Nano'}</span>
              <input type="checkbox" role="switch" checked={useVenice} disabled={busy !== '' || waiting} onChange={event => { setUseVenice(event.target.checked); if (event.target.checked) setUseAbliteration(false) }} />
            </label>
          )}
          {!externalOnly && state?.abliteration?.ready && !state.freeOnly && (
            <label className="jo-chat__switch">
              <span><strong>Abliteration für diese Frage</strong> · {useAbliteration ? 'Nur Fragetext und Antwortstil, kein LifeOS-Wissen oder Verlauf. Keine vertraulichen Angaben. Bis zu ' + formatEur(state.abliteration.maxEur) + ' aus dem gemeinsamen Monatsbudget.' : 'Optional: Arlen 1'}</span>
              <input type="checkbox" role="switch" checked={useAbliteration} disabled={busy !== '' || waiting} onChange={event => { setUseAbliteration(event.target.checked); if (event.target.checked) setUseVenice(false) }} />
            </label>
          )}
          <label className="jo-chat__style">
            <span>Antwortstil</span>
            <select value={style} disabled={busy !== '' || waiting} onChange={event => {
              if (isJoStyle(event.target.value)) { setStyle(event.target.value); saveJoStyle(event.target.value) }
            }}>
              {JO_STYLES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          <div className="jo-chat__composer">
            <button type="button" className="icon-button" onClick={onVoice} aria-label="Frage sprechen" disabled={busy !== ''}><Mic size={18} /></button>
            <textarea ref={inputRef} rows={1} maxLength={2000} value={question} onChange={event => onQuestion(event.target.value)}
              onKeyDown={onKeyDown} placeholder="Frage oder Idee: …" aria-label="Frage an YO" />
            <button type="button" className="icon-button jo-chat__send" onClick={() => void send()} aria-label="Frage senden"
              disabled={externalBlocked || !question.trim() || busy !== '' || waiting}><ArrowUp size={18} /></button>
          </div>
        </>
      )}
    </section>
  )
}
