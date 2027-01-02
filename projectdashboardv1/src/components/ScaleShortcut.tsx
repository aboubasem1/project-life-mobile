import { useState } from 'react'
import type { DeviceSyncCredentials } from '../lib/deviceSync'
import { copyText } from '../lib/share'

/** Single copy buttons for the health shortcuts, so no whole JSON block ends up in one field. */
export function ScaleShortcut({ credentials }: { credentials: DeviceSyncCredentials }) {
  const [copied, setCopied] = useState('')
  const [failed, setFailed] = useState(false)
  const rows = [
    { label: 'URL', hint: 'Oben in die Aktion einsetzen', value: `${window.location.origin}/api/hooks` },
    { label: 'roomId', hint: 'Wert für das Feld roomId', value: credentials.roomId },
    { label: 'deviceToken', hint: 'Wert für das Feld deviceToken. Geheim, nicht teilen', value: credentials.deviceToken, secret: true },
  ]

  async function copy(label: string, value: string) {
    const ok = await copyText(value)
    setCopied(ok ? label : '')
    setFailed(!ok)
  }

  return (
    <>
      <div className="shortcut-recipe-list">
        {rows.map(row => (
          <div className="shortcut-recipe" key={row.label}>
            <div>
              <strong>{row.label}</strong>
              <span>{row.hint}</span>
              <code>{row.secret ? '••••••••' : row.value}</code>
            </div>
            <button
              type="button"
              className="small-button scale-shortcut__copy"
              aria-label={`${row.label} kopieren`}
              onClick={() => void copy(row.label, row.value)}
            >
              {copied === row.label ? 'Kopiert' : 'Kopieren'}
            </button>
          </div>
        ))}
      </div>
      <p role="status" className="settings-help">
        {failed ? 'Kopieren fehlgeschlagen. Bitte noch einmal tippen.' : copied ? `${copied} kopiert.` : ''}
      </p>
      <details className="settings-help">
        <summary>Kurzbefehl auf dem iPhone einrichten</summary>
        <ol>
          <li>Aktion „Health-Messungen suchen“: Typ Gewicht, Startdatum ist heute, neueste zuerst, Limit 1.</li>
          <li>Aktion „Inhalte von URL abrufen“: URL einsetzen, Methode POST, Header leer lassen, Haupttext JSON.</li>
          <li>Vier Textfelder anlegen: <code>roomId</code> und <code>deviceToken</code> mit den Werten von oben, <code>type</code> mit dem Wert <code>log</code>, <code>weightKg</code> mit der Variable „Health-Messungen“ und dort „Wert“.</li>
          <li>Optional als Automation: App Fitdays, „Wird geschlossen“, „Sofort ausführen“.</li>
        </ol>
        <p>Für weitere Werte: Kurzbefehl duplizieren, in der Suche den Typ und im Haupttext das Feld tauschen.</p>
        <ul>
          <li><code>bodyFatPercent</code>: Typ Körperfettanteil, „Wert“. Geht auch als fünftes Feld im Waagen-Kurzbefehl.</li>
          <li><code>steps</code>: Typ Schritte, „Gruppieren nach“ Tag, „Wert“.</li>
          <li><code>sleepHours</code>: Stunden als Zahl (7,5) oder als Dauer (7:30).</li>
        </ul>
        <p>Die Antwort nennt, was gespeichert wurde.</p>
      </details>
    </>
  )
}
