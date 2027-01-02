import { useEffect, useState } from 'react'
import { joLimitUntil, loadJoLimits, type JoLimit } from '../../lib/jo-chat'

const SIGN: Record<JoLimit['state'], [string, string]> = {
  ok: ['🟢', 'frei'], near: ['🟡', 'bald am Limit'], out: ['🔴', 'am Limit'], off: ['⚪', 'aus'], unknown: ['⚪', 'unbekannt'],
}

/** Loaded when the panel opens, because it asks several services. */
export function JoLimits() {
  const [limits, setLimits] = useState<JoLimit[] | null>(null)
  const [problem, setProblem] = useState('')
  useEffect(() => {
    let open = true
    loadJoLimits().then(next => { if (open) setLimits(next) }, (reason: Error) => { if (open) setProblem(reason.message) })
    return () => { open = false }
  }, [])
  return (
    <section>
      <h3>Kontingente</h3>
      <div className="ios-group" aria-busy={!limits && !problem}>
        {problem ? <div className="ios-row" role="alert"><span><small>{problem}</small></span></div>
          : !limits ? <div className="ios-row"><span><small>Lädt…</small></span></div>
          : limits.map(limit => (
            <div key={limit.id} className="ios-row">
              <span><strong>{limit.label}</strong><small>{[limit.text, joLimitUntil(limit.until)].filter(Boolean).join(' ')}</small></span>
              <span role="img" aria-label={SIGN[limit.state][1]}>{SIGN[limit.state][0]}</span>
            </div>
          ))}
      </div>
      <p className="jo-limits__note">Wie viel von einem Abo übrig ist, verraten die Anbieter YO nicht. Er weiß nur, wann ein Limit erreicht ist.</p>
    </section>
  )
}
