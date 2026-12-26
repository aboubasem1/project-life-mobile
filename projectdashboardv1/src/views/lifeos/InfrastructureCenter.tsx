import { useState } from 'react'

type Container = { name: string; state: string; health: string | null; cpuPct: number | null; ramBytes: number | null }
type Snapshot = { sampledAt: string; stale: boolean; dockerAvailable: boolean; containers: Container[]; host: {
  cpuPct: number | null; cpuCores: number; ramTotal: number; ramAvailable: number; diskTotal: number; diskUsed: number; diskFree: number; load1: number | null; uptimeSeconds: number | null
} }
const gb = (n: number | null) => n === null ? '—' : (n / 1024 ** 3).toLocaleString('de-DE', { maximumFractionDigits: 2 }) + ' GiB'
const pct = (n: number | null) => n === null ? '—' : n.toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' %'
const ratio = (used: number, total: number) => total > 0 ? 100 * used / total : null

function Gauge({ label, value, detail }: { label: string; value: number | null; detail: string }) {
  const caution = value !== null && value >= 80
  return <div style={{ minWidth: 0, padding: '12px', border: '1px solid currentColor', borderRadius: 12 }}>
    <span className="field-hint">{label}</span>
    <div style={{ fontSize: '1.6rem', fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{pct(value)}</div>
    {value !== null && <progress aria-label={label} max={100} value={Math.min(100, value)} style={{ width: '100%', accentColor: caution ? '#d97706' : '#16a34a' }} />}
    <p className="field-hint">{detail}</p>
  </div>
}

export function InfrastructureCenter() {
  const [open, setOpen] = useState(false)
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [locked, setLocked] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function refresh() {
    setBusy(true); setError('')
    try {
      const response = await fetch('/api/developer/infrastructure', { credentials: 'same-origin', cache: 'no-store' })
      if (response.status === 401) { setLocked(true); setSnapshot(null); return }
      setLocked(false)
      if (!response.ok) { setSnapshot(null); setError('Kein aktueller Host-Snapshot verfügbar.'); return }
      setSnapshot(await response.json() as Snapshot)
    } catch { setSnapshot(null); setError('Server nicht erreichbar.') }
    finally { setBusy(false) }
  }
  async function login() {
    setBusy(true); setError('')
    try {
      const response = await fetch('/api/developer/session', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })
      setPassword('')
      if (!response.ok) { setError('Admin-Anmeldung fehlgeschlagen.'); return }
      await refresh()
    } catch { setPassword(''); setError('Anmeldung nicht verfügbar.') }
    finally { setBusy(false) }
  }
  async function lock() {
    setSnapshot(null); setLocked(true); setPassword(''); setError('')
    try {
      const response = await fetch('/api/developer/session', { method: 'DELETE', credentials: 'same-origin' })
      if (!response.ok) setError('Abmeldung konnte nicht bestätigt werden.')
    } catch { setError('Abmeldung konnte nicht bestätigt werden.') }
  }

  return <section className="card">
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
      <div><h3>Infrastructure Command Center</h3><p className="field-hint">OVH · Host und Docker · nur Admin</p></div>
      <button type="button" className="secondary-button" aria-expanded={open} onClick={() => {
        if (open) { setOpen(false); setSnapshot(null); setPassword(''); return }
        setOpen(true); void refresh()
      }}>{open ? 'Schließen' : 'Öffnen'}</button>
    </div>
    {open && <>
      {locked && <form onSubmit={event => { event.preventDefault(); void login() }}>
        <label className="field-hint" htmlFor="infra-admin-password">Bestehendes Admin-Passwort</label>
        <input id="infra-admin-password" className="dashboard-plus-input" type="password" autoComplete="current-password"
          value={password} onChange={event => setPassword(event.target.value)} />
        <div className="lifeos-actions"><button type="submit" className="secondary-button" disabled={busy || !password}>Entsperren</button></div>
      </form>}
      {error && <p role="alert" className="lifeos-error">{error}</p>}
      {!locked && <div className="lifeos-actions">
        <button type="button" className="secondary-button" disabled={busy} onClick={() => void refresh()}>Aktualisieren</button>
        {snapshot && <button type="button" className="secondary-button" onClick={() => void lock()}>Abmelden</button>}
      </div>}
      {busy && <p role="status" className="field-hint">Lädt …</p>}
      {snapshot && <div>
        <p className="field-hint" role="status">{snapshot.stale ? 'Veraltet' : 'Snapshot'} · {new Date(snapshot.sampledAt).toLocaleString('de-DE')} · Messintervall 2 Min.</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(150px,100%),1fr))', gap: 10 }}>
          <Gauge label="CPU" value={snapshot.host.cpuPct} detail={snapshot.host.cpuCores + ' logische Kerne · Load ' + (snapshot.host.load1 ?? '—')} />
          <Gauge label="RAM" value={ratio(snapshot.host.ramTotal - snapshot.host.ramAvailable, snapshot.host.ramTotal)} detail={gb(snapshot.host.ramAvailable) + ' verfügbar / ' + gb(snapshot.host.ramTotal)} />
          <Gauge label="SSD" value={ratio(snapshot.host.diskUsed, snapshot.host.diskTotal)} detail={gb(snapshot.host.diskFree) + ' frei / ' + gb(snapshot.host.diskTotal)} />
        </div>
        <p className="field-hint">Uptime: {snapshot.host.uptimeSeconds === null ? '—' : Math.floor(snapshot.host.uptimeSeconds / 3600) + ' Std.'}</p>
        <h4>Docker-Container ({snapshot.containers.length})</h4>
        {!snapshot.dockerAvailable && <p className="lifeos-error">Docker-Metriken nicht verfügbar.</p>}
        {snapshot.containers.map(item => <div key={item.name} className="lifeos-list-item" style={{ overflowWrap: 'anywhere' }}>
          <strong>{item.name}</strong>
          <span>{item.state}{item.health ? ' · ' + item.health : ''} · CPU {pct(item.cpuPct)} · RAM {gb(item.ramBytes)}</span>
        </div>)}
        <p className="field-hint">CPU ist eine kurze Momentaufnahme; Docker-CPU kann bei mehreren Kernen über 100 % liegen. Ab 80 % Ressourcennutzung: Kapazität prüfen.</p>
      </div>}
    </>}
  </section>
}
