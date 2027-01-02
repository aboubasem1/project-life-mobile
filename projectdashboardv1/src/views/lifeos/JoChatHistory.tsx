import { useEffect, useRef, useState } from 'react'
import { Bot, Code2, LockKeyhole, SquarePen, Trash2, Workflow, X } from 'lucide-react'
import { groupChats, type JoChatInfo } from '../../lib/jo-chat'
import { navigateHash, navigateStudiosSection } from '../../lib/routing'

export function JoChatHistory({ chats, current, disabled, onSelect, onNew, onDelete, onDeleteAll, onHide, onLeave }: {
  chats: JoChatInfo[]
  current: string | undefined
  disabled: boolean
  onSelect: (id: string) => void
  onNew: () => void
  onDelete: (id: string) => void
  onDeleteAll: () => void
  onHide: () => void
  onLeave: () => void
}) {
  const [confirm, setConfirm] = useState('')
  const ref = useRef<HTMLElement | null>(null)
  useEffect(() => { ref.current?.focus({ preventScroll: true }) }, [])
  const ask = (id: string, text: string, action: () => void) => confirm === id && (
    <div className="jo-chat__confirm" role="alert">
      <p>{text}</p>
      <button type="button" className="jo-chat__link" onClick={() => setConfirm('')}>Abbrechen</button>
      <button type="button" className="jo-chat__link is-strong is-danger" onClick={() => { setConfirm(''); action() }}>Löschen</button>
    </div>
  )
  return (
    <>
      <div className="jo-scrim" onClick={onHide} aria-hidden />
      <nav ref={ref} tabIndex={-1} className="jo-history" aria-label="Chats">
        <div className="jo-panel__head">
          <strong>Chats</strong>
          <button type="button" className="icon-button" onClick={onHide} aria-label="Chats schließen"><X size={17} /></button>
        </div>
        <button type="button" className="jo-history__new" onClick={onNew}><SquarePen size={17} aria-hidden /> Neuer Chat</button>
        <div className="jo-history__list">
          {!chats.length && <p className="capture-sheet__hint">Noch keine Chats.</p>}
          {groupChats(chats).map(group => (
            <section key={group.label} aria-label={group.label}>
              <h3>{group.label}</h3>
              <ul>
                {group.chats.map(chat => (
                  <li key={chat.id}>
                    <div className={chat.id === current ? 'jo-history__row is-current' : 'jo-history__row'}>
                      <button type="button" onClick={() => onSelect(chat.id)} aria-current={chat.id === current || undefined}>
                        {chat.private && <LockKeyhole size={13} aria-label="Enthält Privates" />}
                        <span>{chat.title || 'Ohne Titel'}</span>
                      </button>
                      <button type="button" className="icon-button" disabled={disabled} onClick={() => setConfirm(chat.id)} aria-label={`Chat löschen: ${chat.title}`}><Trash2 size={15} /></button>
                    </div>
                    {ask(chat.id, 'Diesen Chat auf allen Geräten löschen?', () => onDelete(chat.id))}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {chats.length > 1 && (confirm === 'all'
            ? ask('all', 'Alle Chats auf allen Geräten löschen?', onDeleteAll)
            : <button type="button" className="jo-chat__link is-danger" disabled={disabled} onClick={() => setConfirm('all')}>Alle Chats löschen</button>)}
        </div>
        <div className="jo-history__tools">
          <button type="button" onClick={() => { onLeave(); navigateHash('integrations') }}><Bot size={19} aria-hidden /> Agenten</button>
          <button type="button" onClick={() => { onLeave(); navigateStudiosSection('agents') }}><Workflow size={19} aria-hidden /> Steuerung</button>
          <a href="/developer/" target="_blank" rel="noopener noreferrer"><Code2 size={19} aria-hidden /> Coding</a>
        </div>
      </nav>
    </>
  )
}
