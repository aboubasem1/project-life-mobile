import { blindReview, detectSkill } from '../../lib/jo-skills'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ArrowUp, Check, CodeXml, Copy, LockKeyhole, Menu, Mic, SlidersHorizontal, Sparkles, SquarePen, X } from 'lucide-react'
import {
  askJo, askJoVenice, askJoAbliteration, askJoPaid, askJoSubscription, clearJo, deleteJoChat, formatEur, isStatusTurn, joChatPaired, loadJo, loadJoStyle, routeLabel, saveJoStyle, setJoClaude, setJoFreeOnly, type JoState, type JoTurn,
} from '../../lib/jo-chat'
import { codeAction, isCodeActive, startCode } from '../../lib/jo-code'
import { joAnswerText } from '../../lib/jo-style'
import { JoChatHistory } from './JoChatHistory'
import { JoCodeCard } from './JoCodeCard'
import { JoChatOptions, modelSummary, type JoProvider } from './JoChatOptions'
import { JoLearningAnswer } from './JoLearningAnswer'

/** They only fill the field. Nothing is sent before the owner presses send. */
const STARTERS = [
  { label: 'Status quo', text: 'Status quo' },
  { label: 'Wissen finden', text: 'Was habe ich gespeichert zu ' },
  { label: 'Idee prüfen', text: 'Idee: ' },
  { label: 'Einfach erklären', text: 'Erkläre mir einfach: ' },
]

/** The open chat survives closing the sheet and a voice recording, until the app is reloaded. */
let openChat: string | undefined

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
  const [state, setState] = useState<JoState | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'' | 'ask' | 'paid' | 'setting'>('')
  const [asked, setAsked] = useState({ text: '', chat: '' })
  // An external question always starts on its own, so no earlier chat shows up there.
  const [chatId, setChatId] = useState(() => externalOnly ? crypto.randomUUID() : openChat)
  const chatRef = useRef(chatId)
  const [panel, setPanel] = useState<'' | 'history' | 'options'>('')
  const [copied, setCopied] = useState('')
  const [confirmPaid, setConfirmPaid] = useState('')
  const [provider, setProvider] = useState<JoProvider>('auto')
  /** On: the next message is a coding job. `improves` names the job it improves. */
  const [coding, setCoding] = useState<{ improves?: string } | null>(null)
  const endRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const logRef = useRef<HTMLDivElement | null>(null)
  const menuRef = useRef<HTMLButtonElement | null>(null)
  const modelRef = useRef<HTMLButtonElement | null>(null)

  const turns = state?.turns ?? []
  const askedHere = asked.text !== '' && asked.chat === chatId
  const waiting = busy === '' && Boolean(state?.chats.some(chat => chat.pending) || turns.some(turn => turn.status === 'pending'))
  const lastId = turns.at(-1)?.id
  const working = busy === '' && turns.some(turn => isCodeActive(turn.job))
  const codeOn = coding !== null && !externalOnly && state?.codeReady === true

  const pickChat = (id: string | undefined) => {
    chatRef.current = id
    if (!externalOnly) openChat = id
    setChatId(id)
  }
  /** An answer can arrive after the owner has moved on to another chat. Then only the list changes. */
  const apply = (next: JoState) => {
    if (chatRef.current && next.chatId !== chatRef.current) {
      setState(before => before ? { ...next, chatId: before.chatId, turns: before.turns } : next)
      return
    }
    if (!chatRef.current) pickChat(next.chatId ?? crypto.randomUUID())
    setState(next)
  }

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
    ) ?? []).filter(element => element.getClientRects().length > 0 && !element.closest('[inert]'))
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
    loadJo(chatRef.current).then(next => { if (active) apply(next) }).catch((reason: Error) => { if (active) setError(reason.message) })
    return () => { active = false }
  }, [paired, externalOnly])

  // An answer can still be running, for example after the app was closed or asked on another device.
  useEffect(() => {
    if (!waiting && !working) return
    const timer = window.setInterval(() => { loadJo(chatRef.current).then(apply).catch(() => undefined) }, 3000)
    return () => window.clearInterval(timer)
  }, [waiting, working])

  // A long answer is read from its question on, not from its last line.
  useEffect(() => {
    const log = logRef.current
    const last = log?.querySelector<HTMLElement>('article:last-of-type')
    if (log && last && busy === '' && last.offsetHeight > log.clientHeight) last.scrollIntoView({ block: 'start' })
    else endRef.current?.scrollIntoView({ block: 'end' })
  }, [lastId, busy, chatId])
  useEffect(() => { if (confirmPaid) logRef.current?.querySelector('.jo-chat__confirm')?.scrollIntoView({ block: 'nearest' }) }, [confirmPaid])

  /** Back to the button that opened the panel. Focusing the field would open the phone keyboard. */
  const closePanel = () => {
    const trigger = panel === 'history' ? menuRef : modelRef
    setPanel('')
    window.setTimeout(() => trigger.current?.focus({ preventScroll: true }))
  }

  // Escape closes the open panel first and the whole sheet only after that.
  useEffect(() => {
    if (!panel) return
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopImmediatePropagation()
      closePanel()
    }
    window.addEventListener('keydown', onEscape, true)
    return () => window.removeEventListener('keydown', onEscape, true)
  }, [panel])

  const openOther = (id: string) => {
    setCoding(null)
    setPanel('')
    setError('')
    setConfirmPaid('')
    if (id === chatRef.current) return
    pickChat(id)
    setState(before => before && { ...before, chatId: id, turns: [] })
    loadJo(id).then(apply).catch((reason: Error) => setError(reason.message))
  }
  const newChat = () => {
    setCoding(now => now && {})
    setPanel('')
    setError('')
    setConfirmPaid('')
    // An empty chat is already a new one.
    if (turns.length || askedHere) {
      const id = crypto.randomUUID()
      pickChat(id)
      setState(before => before && { ...before, chatId: id, turns: [] })
    }
    window.setTimeout(() => inputRef.current?.focus())
  }
  const removeChat = (id: string) => void run('setting', async () => {
    const next = await deleteJoChat(id)
    if (id !== chatRef.current) return next
    pickChat(crypto.randomUUID())
    return { ...next, chatId: chatRef.current ?? null, turns: [] }
  })
  const removeAll = () => void run('setting', async () => {
    const next = await clearJo()
    pickChat(crypto.randomUUID())
    return { ...next, chatId: chatRef.current ?? null }
  })
  const copy = (turn: JoTurn) => {
    navigator.clipboard?.writeText(joAnswerText(turn.answer)).then(() => {
      setCopied(turn.id)
      window.setTimeout(() => setCopied(value => value === turn.id ? '' : value), 1600)
    }).catch(() => setError('Kopieren ist hier nicht möglich.'))
  }

  const run = async (kind: 'ask' | 'paid' | 'setting', action: () => Promise<JoState>): Promise<boolean> => {
    setBusy(kind)
    setError('')
    try {
      apply(await action())
      return true
    } catch (reason) {
      setError((reason as Error).message)
      // The server may have finished although the connection dropped.
      await loadJo(chatRef.current).then(apply).catch(() => undefined)
      return false
    } finally {
      setBusy('')
    }
  }

  const externalBlocked = externalOnly && (!state?.venice?.ready || state.freeOnly || provider !== 'venice')
  const send = async () => {
    if (externalBlocked) return
    const text = question.trim()
    if (!text || busy || (waiting && !codeOn)) return
    const chat = chatRef.current ?? crypto.randomUUID()
    pickChat(chat)
    setPanel('')
    setAsked({ text, chat })
    onQuestion('')
    if (codeOn) {
      if (await run('ask', () => startCode(text, chat, coding?.improves))) setCoding(null)
      else onQuestion(text)
    } else if (!await run('ask', () => provider === 'venice' ? askJoVenice(text, style, chat)
      : provider === 'abliteration' ? askJoAbliteration(text, style, chat) : askJo(text, false, style, chat))) onQuestion(text)
    setProvider('auto')
    setAsked({ text: '', chat: '' })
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
    if (!state || turn.parentId || turn.job || isStatusTurn(turn) || turn.route === 'paid' || turn.route === 'subscription' || state.turns.some(item => item.parentId === turn.id)) return null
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
      <div className="jo-chat__head" inert={panel !== ''}>
        {paired && !externalOnly
          ? <button ref={menuRef} type="button" className="icon-button" onClick={() => setPanel('history')} aria-label="Chats anzeigen" aria-expanded={panel === 'history'}><Menu size={19} /></button>
          : <span className="capture-sheet__chrome-spacer" />}
        <h2 id={titleId} className="sr-only">YO fragen</h2>
        {tabs}
        <div className="jo-chat__head-end">
          {paired && !externalOnly && <button type="button" className="icon-button" onClick={newChat} aria-label="Neuer Chat"><SquarePen size={18} /></button>}
          <button type="button" className="icon-button" onClick={onClose} aria-label="Schließen"><X size={19} /></button>
        </div>
      </div>

      {!paired ? (
        <p className="capture-sheet__hint">YO fragt dein Wissen auf dem LifeOS-Server ab. Koppele dieses Gerät zuerst unter Einstellungen → Geräte.</p>
      ) : (
        <>
          <div ref={logRef} className="jo-chat__log" inert={panel !== ''} role="log" aria-live="polite">
            {!state && !error && <p className="capture-sheet__hint">YO lädt…</p>}
            {!externalOnly && state && !turns.length && !askedHere && (
              <div className="jo-chat__empty">
                <strong>Womit kann ich helfen?</strong>
                <p>Frag nach deinem Wissen oder etwas Allgemeines. Private Einträge gehen nie an Gratis-Modelle.</p>
                <div>
                  {STARTERS.map(item => (
                    <button type="button" key={item.label} onClick={() => { onQuestion(item.text); inputRef.current?.focus() }}>{item.label}</button>
                  ))}
                </div>
              </div>
            )}
            {turns.map(turn => (
              <article key={turn.id} className="jo-chat__turn">
                <p className="jo-chat__question">{turn.question}</p>
                {detectSkill(turn.question) && <small>Angefordert · {detectSkill(turn.question)?.name}</small>}
                {turn.status === 'pending' ? <p className="capture-sheet__hint">YO denkt nach…</p> : (
                  <div className="jo-chat__answer">
                    {turn.job && <JoCodeCard id={turn.id} job={turn.job} answer={joAnswerText(turn.answer)} disabled={busy !== ''}
                      onAction={(action, hash) => void run('setting', () => codeAction(action, turn.id, chatRef.current, hash))}
                      onImprove={() => { setCoding({ improves: turn.id }); inputRef.current?.focus() }} />}
                    {turn.answer && !turn.job && <JoLearningAnswer answer={turn.answer}
                      onPractice={turn.id === lastId && !question && !busy && !waiting && !confirmPaid && provider === 'auto'
                        ? draft => {
                            setStyle('interactive')
                            onQuestion(draft)
                            inputRef.current?.focus()
                          }
                        : undefined}
                    />}
                    {turn.sources.length > 0 && (
                      <details className="jo-chat__sources" open={turn.route === 'sources' || undefined}>
                        <summary>{turn.sources.length === 1 ? '1 Quelle' : `${turn.sources.length} Quellen`}</summary>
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
                      </details>
                    )}
                    {turn.notice && <p className="jo-chat__notice">{turn.notice}</p>}
                    {!turn.job && <p className="jo-chat__meta">{routeLabel(turn)}</p>}
                    {!externalOnly && <div className="jo-chat__actions">
                      {turn.answer && (turn.route !== 'sources' || isStatusTurn(turn) || turn.job) && (
                        <button type="button" className="jo-chat__link" onClick={() => copy(turn)}>
                          {copied === turn.id ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} {copied === turn.id ? 'Kopiert' : 'Kopieren'}
                        </button>
                      )}
                      {turn.inherited && turn.id === lastId && (
                        <button type="button" className="jo-chat__link" disabled={busy !== ''} onClick={() => void run('ask', () => askJo(turn.question, true, style, chatRef.current))}>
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
            {askedHere && (
              <article className="jo-chat__turn">
                <p className="jo-chat__question">{asked.text}</p>
                <p className="capture-sheet__hint"><Sparkles size={14} className="capture-sheet__spin" aria-hidden /> {codeOn ? 'YO übergibt den Auftrag…' : 'YO denkt nach…'}</p>
              </article>
            )}
            <div ref={endRef} />
          </div>

          {waiting && !turns.some(turn => turn.status === 'pending') && <p className="jo-chat__notice" role="status">YO beantwortet noch eine Frage in einem anderen Chat.</p>}
          {error && <p className="capture-sheet__error" role="alert">{error}</p>}
          {externalOnly && externalBlocked && <p role="status">{
            !state?.venice?.ready ? 'Venice ist derzeit nicht verfügbar.' :
              state.freeOnly ? 'Bezahlte Modelle sind gesperrt.' : 'Aktiviere Venice unter „Modell“, um extern zu senden.'
          }</p>}
          <div className="jo-chat__composer" inert={panel !== ''}>
            <textarea ref={inputRef} rows={1} maxLength={2000} value={question} onChange={event => onQuestion(event.target.value)}
              onKeyDown={onKeyDown} placeholder={codeOn ? coding?.improves ? 'Was soll besser werden?' : 'Was soll an LifeOS geändert werden?' : 'Frag YO …'} aria-label="Frage an YO" />
            <div>
              {state?.codeReady && !externalOnly && (
                <button type="button" className="jo-chat__code" aria-pressed={codeOn} onClick={() => { setCoding(codeOn ? null : {}); inputRef.current?.focus() }}>
                  <CodeXml size={15} aria-hidden /> {codeOn && coding?.improves ? 'Nachbessern' : 'Coding'}
                </button>
              )}
              {codeOn ? <span className="jo-chat__model">Claude, sonst Codex</span> : <button ref={modelRef} type="button" className="jo-chat__model" aria-expanded={panel === 'options'} onClick={() => setPanel('options')}>
                <SlidersHorizontal size={15} aria-hidden /> <span className="sr-only">Modell: </span><span>{modelSummary(state, provider)}</span>
              </button>}
              <button type="button" className="icon-button" onClick={onVoice} aria-label="Frage sprechen" disabled={busy !== ''}><Mic size={18} /></button>
              <button type="button" className="icon-button jo-chat__send" onClick={() => void send()} aria-label="Frage senden"
                disabled={externalBlocked || !question.trim() || busy !== '' || (waiting && !codeOn)}><ArrowUp size={18} /></button>
            </div>
          </div>
          {panel === 'options' && (
            <JoChatOptions state={state} provider={provider} style={style} externalOnly={externalOnly} disabled={busy !== '' || waiting}
              canUseSkill={name => question.length + name.length + 2 <= 2000}
              onProvider={setProvider}
              onStyle={next => { setStyle(next); saveJoStyle(next) }}
              onFreeOnly={next => { setConfirmPaid(''); setProvider('auto'); void run('setting', () => setJoFreeOnly(next, chatRef.current)) }}
              onClaude={change => void run('setting', () => setJoClaude(change, chatRef.current))}
              onSkill={name => { onQuestion(`${name}: ${question}`); setPanel(''); window.setTimeout(() => inputRef.current?.focus()) }}
              onHide={closePanel} />
          )}
          {panel === 'history' && (
            <JoChatHistory chats={state?.chats ?? []} current={chatId} disabled={busy !== ''} onSelect={openOther} onNew={newChat}
              onDelete={removeChat} onDeleteAll={removeAll} onHide={closePanel} onLeave={onClose} />
          )}
        </>
      )}
    </section>
  )
}
