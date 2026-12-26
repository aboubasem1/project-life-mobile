import { Fragment, useEffect, useState } from 'react'
import {
  CHATGPT_USAGE_URL, allowPrivateForChatGpt, beginChatGptLogin, disconnectChatGpt, loadSubscription, loginCommands, type Subscription,
} from '../../lib/chatgpt'
import { loadSyncCredentials } from '../../lib/deviceSync'

/** Connects the owner's ChatGPT plan. The sign-in itself runs on a computer and never touches this app. */
export function ChatGptAccess() {
  const paired = Boolean(loadSyncCredentials())
  const [state, setState] = useState<Subscription | null>(null)
  const [code, setCode] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)

  useEffect(() => {
    if (!paired) return
    let active = true
    loadSubscription().then(next => { if (active) setState(next) }).catch((reason: Error) => { if (active) setError(reason.message) })
    return () => { active = false }
  }, [paired])

  // While a code is open the sign-in finishes on another computer.
  useEffect(() => {
    if (!code) return
    const timer = window.setInterval(() => {
      loadSubscription().then(next => {
        setState(next)
        if (!next.connected) return
        setCode('')
        setMessage('Du nutzt jetzt dein ChatGPT-Abo.')
      }).catch(() => undefined)
    }, 3000)
    return () => window.clearInterval(timer)
  }, [code])

  const run = async (action: () => Promise<Subscription>, done: (next: Subscription) => void) => {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const next = await action()
      setState(next)
      done(next)
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const copy = (value: string) => {
    navigator.clipboard.writeText(value).then(() => setMessage('Kopiert.'), () => setMessage('Bitte den Text manuell kopieren.'))
  }

  return (
    <section className="card agent-access">
      <span className="eyebrow">YO</span>
      <h3>ChatGPT-Abo</h3>
      {!paired ? <p className="field-hint">Koppele dieses Gerät zuerst unter Einstellungen → Geräte.</p> : (
        <>
          <p className="field-hint">
            YO beantwortet deine Fragen zuerst mit deinem ChatGPT-Abo (Plus oder Pro). Gratis-Modelle antworten nur, wenn sonst nichts verfügbar ist.
            LifeOS selbst berechnet dafür nichts.
          </p>
          <p role="status" className="field-hint">{message}</p>
          {error && <p className="lifeos-error" role="alert">{error}</p>}
          {state && !state.available && <p className="lifeos-error">Der ChatGPT-Dienst auf dem Server antwortet gerade nicht.</p>}
          {state?.otherRoom && <p className="field-hint">Das Abo ist verbunden, aber dieses Gerät gehört zu einem anderen LifeOS-Raum. Öffne auf dem Gerät mit dem Abo Einstellungen → Geräte → „Weiteres Gerät koppeln“. Trenne hier unter Geräte den Sync und gib den Code ein. Danach gilt das Abo auf beiden.</p>}

          {state?.connected && (
            <div className="agent-item">
              <strong>Verbunden{state.email ? ` mit ${state.email}` : ''}</strong>
              <p className="field-hint">
                {state.limited ? 'Das Nutzungslimit ist erreicht. YO versucht es später wieder. ' : ''}
                Limits und Credits steuerst du bei ChatGPT. Schalte Credits für LifeOS dort aus, wenn sicher nichts extra kosten soll.
              </p>
              <a className="jo-chat__link" href={CHATGPT_USAGE_URL} target="_blank" rel="noreferrer">Nutzung verwalten</a>
              <label className="lifeos-check-row">
                <input type="checkbox" checked={state.privateOk} disabled={busy}
                  onChange={event => void run(() => allowPrivateForChatGpt(event.target.checked), () => undefined)} />
                <span>Private Fragen und Einträge dürfen an OpenAI gehen</span>
              </label>
              {confirm ? (
                <div className="lifeos-actions">
                  <button type="button" className="secondary-button" onClick={() => setConfirm(false)}>Abbrechen</button>
                  <button type="button" className="primary-button" disabled={busy}
                    onClick={() => void run(disconnectChatGpt, next => {
                      setConfirm(false)
                      setMessage(next.revoked ? 'Getrennt.' : 'Auf dem Server gelöscht. OpenAI hat das Ende nicht bestätigt: Trenne LifeOS auch in den ChatGPT-Einstellungen.')
                    })}>Jetzt trennen</button>
                </div>
              ) : <button type="button" className="secondary-button" disabled={busy} onClick={() => setConfirm(true)}>Trennen</button>}
            </div>
          )}

          {state?.available && !state.connected && !state.otherRoom && (
            <div className="agent-item">
              <strong>{state.needsLogin ? 'Neu anmelden' : 'Verbinden'}</strong>
              <p className="field-hint">
                Du brauchst einmal einen Computer mit Browser und Node.js (nodejs.org). Die Anmeldung läuft dort direkt bei OpenAI.
                Danach liegt sie nur im ChatGPT-Dienst auf deinem Server.
              </p>
              {!code ? (
                <button type="button" className="primary-button" disabled={busy} onClick={() => void run(beginChatGptLogin, next => setCode(next.code ?? ''))}>
                  Anmeldung vorbereiten
                </button>
              ) : (
                <>
                  <p className="field-hint">Öffne am Computer das Terminal (Windows: Eingabeaufforderung) und führe nacheinander aus. Der Code gilt 15 Minuten.</p>
                  {loginCommands(window.location.origin, code).map(line => (
                    <Fragment key={line}>
                      <code className="agent-access__code">{line}</code>
                      <button type="button" className="secondary-button" onClick={() => copy(line)}>Kopieren</button>
                    </Fragment>
                  ))}
                  <p className="field-hint">Warte auf die Anmeldung…</p>
                </>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}
