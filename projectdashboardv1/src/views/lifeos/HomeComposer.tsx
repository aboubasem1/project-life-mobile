import { useEffect, useRef, useState } from 'react'
import { AudioLines, BookPlus, Bot, Boxes, Clapperboard, FileUp, Link2, ListPlus, Mic, NotebookPen, Plus, Search, Send, Video, X } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { speechRecognitionCtor } from '../../lib/decision-engine/transcription'
import { type SearchHit } from '../../lib/lifeos'
import { moveHitSelection, topHits } from '../../lib/hitNavigation'
import { touchFeedback } from './homeFeedback'
import { KIND_LABELS } from './CommandPalette'

const sources = [['Task', ListPlus], ['Notiz', NotebookPen], ['Link', Link2], ['Video', Video], ['Reel-Transkript', Clapperboard], ['Upload', FileUp]] as const
export type HomeActions = {
  onCreate: (kind: typeof sources[number][0] | 'Wissen', raw: string) => void
  onArea: (target: string | number) => void
  onSearch: () => void
  onOpenYo: (raw: string) => void
  search?: (query: string) => SearchHit[]
  onOpenHit?: (hit: SearchHit) => void
}

const HITS_ID = 'home-composer-hits'

export function HomeComposer({ onCreate, onArea, onSearch, onOpenYo, search, onOpenHit, query, change, close }: HomeActions & {
  query: string; change: (text: string) => void; close: () => void
}) {
  const reduced = useReducedMotion()
  const modal = useRef<HTMLDialogElement>(null)
  const speech = useRef<InstanceType<NonNullable<ReturnType<typeof speechRecognitionCtor>>> | null>(null)
  const [listening, setListening] = useState(false)
  const [notice, setNotice] = useState('')
  const [marked, setMarked] = useState<number | null>(null)
  const trimmed = query.trim()
  const hits = trimmed.length >= 2 ? topHits(search?.(trimmed) ?? [], trimmed, 6) : []
  const activeMark = marked !== null && marked < hits.length ? marked : null
  useEffect(() => () => {
    const active = speech.current
    if (active) {
      active.onresult = active.onerror = active.onend = null
      active.stop()
    }
  }, [])

  function listen() {
    touchFeedback()
    if (speech.current) { speech.current.stop(); return }
    const Voice = speechRecognitionCtor()
    if (!Voice) { setNotice('Nutze die Diktierfunktion deiner Tastatur.'); return }
    setNotice('')
    try {
      const voice = new Voice()
      voice.lang = 'de-DE'
      voice.onresult = event => {
        const words = event.results[0]?.[0]?.transcript
        if (words) {
          change([query.trim(), words].filter(Boolean).join(' ').slice(0, 2000))
          setMarked(null)
        }
      }
      voice.onerror = () => setNotice('Diktat nicht verfügbar. Mikrofonfreigabe prüfen.')
      voice.onend = () => { speech.current = null; setListening(false) }
      voice.start()
      speech.current = voice
      setListening(true)
    } catch { setNotice('Diktat nicht verfügbar. Nutze das Tastaturmikrofon.') }
  }

  function create(kind: Parameters<HomeActions['onCreate']>[0], text = query) {
    modal.current?.close()
    touchFeedback()
    onCreate(kind, text)
  }

  function submit() {
    const raw = query.trim()
    const command = raw.match(/^\/?(task|aufgabe|wissen|notiz)[: ]+(.+)/i)
    if (command) {
      create(/task|aufgabe/i.test(command[1]) ? 'Task' : /notiz/i.test(command[1]) ? 'Notiz' : 'Wissen', command[2])
      return
    }
    touchFeedback()
    onOpenYo(raw)
    change('')
    close()
  }

  function openHit(hit: SearchHit) {
    modal.current?.close()
    touchFeedback()
    onOpenHit?.(hit)
    change('')
    close()
  }

  return <motion.div className="yo-compose" initial={{height:0, opacity:0}} animate={{height:'auto', opacity:1}}
    exit={{height:0, opacity:0}} transition={{duration:reduced ? 0 : .26, ease:[.22,1,.36,1]}}>
    <form className="composer" onSubmit={event => {event.preventDefault(); submit()}}>
      <button type="button" className="icon" aria-label="Hinzufügen" aria-haspopup="dialog"
        onClick={() => { touchFeedback(); modal.current?.showModal() }}><Plus /></button>
      <input autoFocus aria-label="Frag YO" placeholder="Frag YO …" value={query} maxLength={2000}
        role="combobox" aria-expanded={hits.length > 0} aria-controls={hits.length > 0 ? HITS_ID : undefined}
        aria-autocomplete="list" aria-activedescendant={activeMark !== null ? `${HITS_ID}-${activeMark}` : undefined}
        onChange={event => { change(event.target.value); setMarked(null) }} onKeyDown={event => {
          const plainArrow = hits.length > 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.nativeEvent.isComposing
          if (event.key === 'ArrowDown' && plainArrow) {
            event.preventDefault()
            setMarked(current => moveHitSelection(current, hits.length, 1))
          } else if (event.key === 'ArrowUp' && plainArrow) {
            event.preventDefault()
            setMarked(current => moveHitSelection(current, hits.length, -1))
          } else if (event.key === 'Enter') {
            if (activeMark !== null && hits[activeMark]) {
              event.preventDefault()
              openHit(hits[activeMark])
            }
          } else if (event.key === 'Escape') {
            setMarked(null)
            close()
            event.currentTarget.closest('.focus-home__hero')?.querySelector('button')?.focus()
          }
        }} />
      <button type="button" className="icon" aria-label={listening ? 'Diktat beenden' : 'Diktieren'} aria-pressed={listening} onClick={listen}>
        {listening ? <AudioLines /> : <Mic />}
      </button>
      <button className="round" type="submit" disabled={listening} aria-label={query.trim() ? 'An YO senden' : 'Im YO-Chat öffnen'}><Send /></button>
    </form>
    {hits.length > 0 && (
      <div className="compose-hits" role="listbox" id={HITS_ID} aria-label="Suchtreffer">
        {hits.map((hit, index) => (
          <button key={`${hit.kind}-${hit.id}`} type="button" role="option" id={`${HITS_ID}-${index}`}
            tabIndex={-1} aria-selected={activeMark === index} onClick={() => openHit(hit)}>
            <span className="compose-hits__title">{hit.title}</span>
            <span className="compose-hits__kind">{KIND_LABELS[hit.kind]}</span>
          </button>
        ))}
      </div>
    )}
    {notice && <small role="status">{notice}</small>}
    <div className="quickIcons" role="group" aria-label="Schnellaktionen">
      {([
        ['Aufgabe erstellen', 'Aufgabe', ListPlus, () => create('Task')],
        ['Wissen hinzufügen', 'Wissen', BookPlus, () => create('Wissen')],
        ['Agent starten', 'Agent', Bot, () => onArea(1)],
        ['Werkstatt öffnen', 'Werkstatt', Boxes, () => onArea('werkstatt=')],
      ] as const).map(([label, name, Icon, action], index) =>
        <motion.button type="button" key={label} aria-label={label} title={label} onClick={action}
          initial={reduced ? false : {y:9,opacity:0}} animate={{y:0,opacity:1}}
          transition={{duration:reduced ? 0 : .19, delay:reduced ? 0 : index * .035}}><span><Icon /></span>{name}</motion.button>)}
    </div>
    <dialog className="yo-add" ref={modal} aria-label="Hinzufügen" onClick={event => {
      if (event.target === modal.current) modal.current.close()
    }}>
      <div>
        <button type="button" aria-label="Schließen" onClick={() => modal.current?.close()}><X /></button>
        <button type="button" onClick={() => {modal.current?.close(); onSearch()}}><Search />LifeOS durchsuchen</button>
        {sources.map(([kind, Icon]) => <button key={kind} type="button" onClick={() => create(kind)}><Icon />{kind === 'Task' ? 'Aufgabe erstellen' : kind}</button>)}
      </div>
    </dialog>
  </motion.div>
}
