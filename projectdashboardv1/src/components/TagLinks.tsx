import { useState } from 'react'
import type { DeviceSyncCredentials } from '../lib/deviceSync'
import { makeTagToken, shakeAction, TAG_ACTIONS, type TagChoice } from '../lib/tagLinks'

export function TagLinks({ credentials }: { credentials: DeviceSyncCredentials }) {
  const [action, setAction] = useState<TagChoice>('focus')
  const [protein, setProtein] = useState('')
  const [calories, setCalories] = useState('')
  const [status, setStatus] = useState('')
  const selected = TAG_ACTIONS.find(item => item.id === action)!
  const signed = action === 'shake' ? shakeAction(Number(protein), Number(calories)) : action

  async function copyLink() {
    if (!signed) return setStatus('Bitte Protein oder Kalorien als ganze Zahl eintragen.')
    try {
      const link = makeTagToken(credentials.roomId, credentials.deviceToken, signed)
        .then(token => `${window.location.origin}/api/tags/${token}`)
      // Safari requires clipboard access to start within the tap gesture.
      if (typeof ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new ClipboardItem({
          'text/plain': link.then(value => new Blob([value], { type: 'text/plain' })),
        })])
      } else {
        await navigator.clipboard.writeText(await link)
      }
      setStatus(`Link für „${selected.label}“ kopiert. Weiter in der App Kurzbefehle.`)
    } catch {
      setStatus('Kopieren fehlgeschlagen. Bitte noch einmal tippen.')
    }
  }

  return (
    <div className="tag-links">
      <label htmlFor="tag-action">Was soll der Tag tun?</label>
      <select id="tag-action" value={action} onChange={event => {
        setAction(event.target.value as TagChoice)
        setStatus('')
      }}>
        {TAG_ACTIONS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
      <p className="settings-help">{selected.hint}</p>
      {action === 'shake' && (
        <div className="tag-links__values">
          <label>Protein (g)
            <input inputMode="numeric" value={protein} onChange={event => { setProtein(event.target.value); setStatus('') }} />
          </label>
          <label>Kalorien (kcal)
            <input inputMode="numeric" value={calories} onChange={event => { setCalories(event.target.value); setStatus('') }} />
          </label>
        </div>
      )}
      <button type="button" className="primary-button" onClick={() => void copyLink()}>Link kopieren</button>
      <p role="status" className="settings-help">{status}</p>
      <details className="settings-help">
        <summary>Tag auf dem iPhone einrichten</summary>
        <ol>
          <li>Kurzbefehle öffnen, „Automation“, neue Automation, „NFC“ wählen und den Tag scannen.</li>
          <li>„Sofort ausführen“ wählen, damit keine Rückfrage kommt.</li>
          {action === 'inbox' && <li>Aktion „Text diktieren“ hinzufügen.</li>}
          <li>Aktion „Inhalte von URL abrufen“ hinzufügen, Link einsetzen, Methode auf POST stellen.</li>
          {action === 'inbox' && <li>Anfragetext „JSON“, neues Textfeld mit dem Schlüssel text, als Wert den diktierten Text.</li>}
          <li>Optional: „Wert aus Wörterbuch abrufen“ mit dem Schlüssel message und „Mitteilung anzeigen“.</li>
        </ol>
        <p>Der Tag selbst bleibt leer, das iPhone erkennt ihn wieder. Derselbe Link geht auch in Automationen für Fokus, Uhrzeit oder Ort.</p>
        <p>Der Link kann nur diese eine Aktion auslösen. Als Antwort nennt er höchstens die Tagessumme von Wasser oder Shakes. Er gilt, solange dieser Geräte-Sync besteht. Nicht weitergeben.</p>
      </details>
    </div>
  )
}
