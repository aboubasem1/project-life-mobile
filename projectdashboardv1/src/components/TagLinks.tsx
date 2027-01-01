import { useState } from 'react'
import type { DeviceSyncCredentials } from '../lib/deviceSync'
import { makeTagToken, tagAction, TAG_ACTIONS, type TagActionId } from '../lib/tagLinks'

export function TagLinks({ credentials }: { credentials: DeviceSyncCredentials }) {
  const [action, setAction] = useState<TagActionId>('focus')
  const [status, setStatus] = useState('')
  const selected = tagAction(action)!

  async function copyLink() {
    try {
      const link = makeTagToken(credentials.roomId, credentials.deviceToken, action)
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
        setAction(event.target.value as TagActionId)
        setStatus('')
      }}>
        {TAG_ACTIONS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
      <p className="settings-help">{selected.hint}</p>
      <button type="button" className="primary-button" onClick={() => void copyLink()}>Link kopieren</button>
      <p role="status" className="settings-help">{status}</p>
      <details className="settings-help">
        <summary>Tag auf dem iPhone einrichten</summary>
        <ol>
          <li>Kurzbefehle öffnen, „Automation“, neue Automation, „NFC“ wählen und den Tag scannen.</li>
          <li>„Sofort ausführen“ wählen, damit keine Rückfrage kommt.</li>
          <li>Aktion „Inhalte von URL abrufen“ hinzufügen, Link einsetzen, Methode auf POST stellen.</li>
          <li>Optional: „Wert aus Wörterbuch abrufen“ mit dem Schlüssel message und „Mitteilung anzeigen“.</li>
        </ol>
        <p>Der Tag selbst bleibt leer, das iPhone erkennt ihn wieder. Derselbe Link geht auch in Automationen für Fokus, Uhrzeit oder Ort.</p>
        <p>Der Link kann nur diese eine Aktion auslösen und nichts lesen. Er gilt, solange dieser Geräte-Sync besteht. Nicht weitergeben.</p>
      </details>
    </div>
  )
}
