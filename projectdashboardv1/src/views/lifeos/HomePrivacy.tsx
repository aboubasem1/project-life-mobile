import { useRef } from 'react'
import { Globe, LockKeyhole, MessageCircle, Moon, Shield, X } from 'lucide-react'
import { touchFeedback } from './homeFeedback'

export function HomePrivacy({ chat, notes, theme }: {
  chat: (external: boolean) => void; notes: () => void; theme: () => void
}) {
  const panel = useRef<HTMLDialogElement>(null)
  function pick(action: () => void) {
    panel.current?.close()
    action()
  }
  return <>
    <button className="home-shield" aria-label="Privatsphäre und Sicherheit" aria-haspopup="dialog"
      onClick={() => { touchFeedback(); panel.current?.showModal() }}><Shield size={20} /></button>
    <dialog ref={panel} className="home-privacy" aria-label="Privatsphäre und Sicherheit" onClick={event => {
      if (event.currentTarget === event.target) panel.current?.close()
    }}>
      <section>
        <div><strong>Privatsphäre und Sicherheit</strong><button aria-label="Schließen" onClick={() => panel.current?.close()}><X size={19} /></button></div>
        <button onClick={() => pick(() => chat(false))}><MessageCircle /><span>YO mit LifeOS<small>Im bestehenden Chat fragen</small></span></button>
        <button onClick={() => pick(notes)}><LockKeyhole /><span>Private Notizen<small>Ohne KI und Agenten</small></span></button>
        <button onClick={() => pick(() => chat(true))}><Globe /><span>Externe Frage<small>Venice ohne LifeOS-Kontext. Kosten möglich.</small></span></button>
        <button onClick={() => pick(theme)}><Moon />Theme wechseln</button>
      </section>
    </dialog>
  </>
}
