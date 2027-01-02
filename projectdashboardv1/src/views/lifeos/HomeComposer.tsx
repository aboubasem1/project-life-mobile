import { useEffect, useRef, useState } from 'react'
import { AudioLines, BookPlus, Bot, Boxes, Clapperboard, FileUp, Link2, ListPlus, Mic, NotebookPen, Plus, Search, Send, Video, X } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { speechRecognitionCtor } from '../../lib/decision-engine/transcription'
import { touchFeedback } from './homeFeedback'

const sources = [['Task', ListPlus], ['Notiz', NotebookPen], ['Link', Link2], ['Video', Video], ['Reel-Transkript', Clapperboard], ['Upload', FileUp]] as const
export type HomeActions = {
  onCreate: (kind: typeof sources[number][0] | 'Wissen', raw: string) => void
  onArea: (target: string | number) => void
  onSearch: () => void
  onOpenYo: (raw: string) => void
}

export function HomeComposer({ onCreate, onArea, onSearch, onOpenYo, query, change, close }: HomeActions & {
  query: string; change: (text: string) => void; close: () => void
}) {
  const reduced = useReducedMotion()
  const modal = useRef<HTMLDialogElement>(null)
  const speech = useRef<InstanceType<NonNullable<ReturnType<typeof speechRecognitionCtor>>> | null>(null)
  const [listening, setListening] = useState(false)
  const [notice, setNotice] = useState('')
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
        if (words) change([query.trim(), words].filter(Boolean).join(' ').slice(0, 2000))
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

  return <motion.div className="yo-compose" initial={{height:0, opacity:0}} animate={{height:'auto', opacity:1}}
    exit={{height:0, opacity:0}} transition={{duration:reduced ? 0 : .26, ease:[.22,1,.36,1]}}>
    <form className="composer" onSubmit={event => {event.preventDefault(); submit()}}>
      <button type="button" className="icon" aria-label="Hinzufügen" aria-haspopup="dialog"
        onClick={() => { touchFeedback(); modal.current?.showModal() }}><Plus /></button>
      <input autoFocus aria-label="Frag YO" placeholder="Frag YO …" value={query} maxLength={2000}
        onChange={event => change(event.target.value)} onKeyDown={event => {
          if (event.key === 'Escape') {
            close()
            event.currentTarget.closest('.focus-home__hero')?.querySelector('button')?.focus()
          }
        }} />
      <button type="button" className="icon" aria-label={listening ? 'Diktat beenden' : 'Diktieren'} aria-pressed={listening} onClick={listen}>
        {listening ? <AudioLines /> : <Mic />}
      </button>
      <button className="round" type="submit" disabled={listening} aria-label={query.trim() ? 'An YO senden' : 'Im YO-Chat öffnen'}><Send /></button>
    </form>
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
