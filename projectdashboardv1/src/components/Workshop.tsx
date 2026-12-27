import { MarketRadar } from '../views/MarketRadar'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { X } from 'lucide-react'
import { IconButton } from './ui'


const studioKey = 'lifeos.workshop.studio.v1'

function validStudio(raw: string) {
  const value = raw.trim().toLowerCase()
  return /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)?\.chatgpt\.site\/?$/.test(value) ? value.replace(/\/$/, '') : ''
}

export function Workshop({ close }: { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [studio, setStudio] = useState(() => {
    try { return validStudio(localStorage.getItem(studioKey) ?? '') } catch { return '' }
  })
  const [draft, setDraft] = useState(() => {
    const hash = window.location.hash
    return hash.startsWith('#werkstatt=') ? validStudio(hash.slice(11)) || studio : studio
  })
  const [editing, setEditing] = useState(!studio || draft !== studio)
  const [notice, setNotice] = useState('')
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  function save(event: FormEvent) {
    event.preventDefault()
    const value = validStudio(draft)
    if (!value) return setNotice('Bitte die vollständige HTTPS-Adresse des Druckstudios auf chatgpt.site eingeben.')
    try {
      localStorage.setItem(studioKey, value)
      setNotice('Adresse auf diesem Gerät gespeichert.')
    } catch { setNotice('Die Adresse gilt nur bis zum Schließen dieses Fensters.') }
    setStudio(value)
    setEditing(false)
  }
  return (
    <dialog ref={dialog} aria-labelledby="workshop-title" onCancel={close}
      style={{ width:'min(92vw, 460px)', maxHeight:'88dvh', margin:'auto', padding:20, border:0, borderRadius:22, color:'inherit', background:'var(--surface, Canvas)', overflowY:'auto' }}>
      <div className="modal-header">
        <h2 id="workshop-title">Werkstatt</h2>
        <IconButton label="Schließen" onClick={close}><X size={18} /></IconButton>
      </div>
      <div style={{ display:'grid', gap:12, gridTemplateColumns:'minmax(0,1fr)' }}>
        <h3>CoolPod 55</h3>
        <a className="secondary-button" href="/coolpod-messkarte.html" target="_blank" rel="noopener noreferrer">Passprobe</a>
        <a className="secondary-button" href="/coolpod-messkarte.html#cold" target="_blank" rel="noopener noreferrer">Kühlvergleich</a>
        <details open={Boolean(studio)}><summary>Druckstudio</summary>
        <strong>Werkform · Druckstudio</strong>
        <p>Aufträge und Dateien bleiben im geschützten Studio. Die Verknüpfung gilt für diesen Browser.</p>
        {editing ? (
          <form onSubmit={save} style={{ display:'grid', gap:10, minWidth:0 }}>
            <label htmlFor="studio-url">Studio-Adresse prüfen</label>
            <input id="studio-url" type="url" required autoComplete="off" value={draft} style={{ width:'100%', minWidth:0, fontSize:16, minHeight:44 }}
              onChange={event => setDraft(event.target.value)} />
            <button type="submit" className="primary-button">Adresse speichern</button>
            {studio && <button type="button" className="text-button" onClick={() => {setDraft(studio); setEditing(false); setNotice('')}}>Abbrechen</button>}
          </form>
        ) : (
          <>
            <a className="primary-button" target="_blank" rel="noopener noreferrer" href={studio}>Druckstudio öffnen</a>
            <button type="button" className="text-button" onClick={() => {setEditing(true); setNotice('')}}>Adresse ändern</button>
          </>
        )}
        {notice && <p role="status">{notice}</p>}
        </details>
        <MarketRadar />
      </div>
    </dialog>
  )
}
