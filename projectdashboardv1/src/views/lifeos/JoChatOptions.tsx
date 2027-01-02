import { useEffect, useId, useRef } from 'react'
import { ChevronRight, X } from 'lucide-react'
import { CheckRow, Segmented, SwitchRow } from '../../components/IosControls'
import { formatEur, type JoState } from '../../lib/jo-chat'
import { CHATGPT_USAGE_URL } from '../../lib/chatgpt'
import { activity, modelActivity, skills } from '../../lib/jo-skills'
import { JoLimits } from './JoLimits'
import { JO_STYLES, type JoStyle } from '../../lib/jo-style'

export type JoProvider = 'auto' | 'venice' | 'abliteration'

/** What answers next, in one short line. */
export function modelSummary(state: JoState | null, provider: JoProvider): string {
  if (provider !== 'auto') return provider === 'venice' ? 'Venice' : 'Abliteration'
  const claude = state?.claude?.ready && state.claude.on && !state.freeOnly
  if (state?.subscription.limited) return state.freeOnly ? 'ChatGPT am Limit · Gratis' : claude ? 'ChatGPT am Limit · Claude' : 'ChatGPT am Limit · Ersatz'
  if (state?.subscription.needsLogin) return 'ChatGPT abgemeldet'
  if (state?.subscription.ready) return 'ChatGPT'
  if (claude) return 'Claude'
  return state && !state.freeOnly && state.paid.ready ? state.paid.model : 'Auto'
}

export function JoChatOptions({ state, provider, style, externalOnly, disabled, canUseSkill, onProvider, onStyle, onFreeOnly, onClaude, onSkill, onHide }: {
  state: JoState | null
  provider: JoProvider
  style: JoStyle
  externalOnly: boolean
  disabled: boolean
  canUseSkill: (name: string) => boolean
  onProvider: (next: JoProvider) => void
  onStyle: (next: JoStyle) => void
  onFreeOnly: (next: boolean) => void
  onClaude: (change: { claudeOn?: boolean; claudePrivate?: boolean }) => void
  onSkill: (name: string) => void
  onHide: () => void
}) {
  const ref = useRef<HTMLDivElement | null>(null)
  const titleId = useId()
  const group = useId()
  useEffect(() => { ref.current?.focus({ preventScroll: true }) }, [])
  const stats = activity(state?.turns ?? [])
  const plan = state?.subscription
  const offers = ([['venice', 'Venice', 'Mistral 5 Nano'], ['abliteration', 'Abliteration', 'Arlen 1']] as const)
    .filter(([id]) => state?.[id]?.ready && !state.freeOnly && !(externalOnly && id === 'abliteration'))
  return (
    <>
      <div className="jo-scrim" onClick={onHide} aria-hidden />
      <div ref={ref} tabIndex={-1} className="jo-options" role="group" aria-labelledby={titleId}>
        <div className="jo-panel__head">
          <strong id={titleId}>Modell und Antwort</strong>
          <button type="button" className="icon-button" onClick={onHide} aria-label="Einstellungen schließen"><X size={17} /></button>
        </div>
        <Segmented label="Antwortstil" value={style} options={JO_STYLES} disabled={disabled} onChange={onStyle} />

        <div className="ios-group">
          {(plan?.connected || plan?.needsLogin) && (
            <div className="ios-row">
              <span><strong>ChatGPT-Abo</strong><small>{plan.needsLogin ? 'Bitte unter Einstellungen → Integrationen neu anmelden'
                : plan.limited ? 'Limit erreicht, YO weicht aus' : 'Verbunden'}</small></span>
              {plan.connected && <a href={CHATGPT_USAGE_URL} target="_blank" rel="noreferrer">Nutzung</a>}
            </div>
          )}
          <SwitchRow label="Kostenlos" checked={state?.freeOnly ?? true} disabled={!state || disabled} onChange={onFreeOnly}
            hint={state?.freeOnly === false
              ? `${state.paid.model} springt ein · ${formatEur(state.paid.monthEur)} von ${formatEur(state.paid.monthLimitEur)} im Monat`
              : 'Bezahlte Modelle gesperrt'} />
          {state?.claude?.ready && (
            <SwitchRow label="Claude als Ersatz" checked={state.claude.on} disabled={disabled || state.freeOnly} onChange={claudeOn => onClaude({ claudeOn })}
              hint={state.freeOnly ? 'Gesperrt, solange „Kostenlos“ an ist' : 'Springt ein, wenn ChatGPT nicht kann. Im selben Monatslimit'} />
          )}
          {state?.claude?.ready && state.claude.on && (
            <SwitchRow label="Auch für Privates" checked={state.claude.privateOk} disabled={disabled || state.freeOnly} onChange={claudePrivate => onClaude({ claudePrivate })}
              hint="Private Fragen und passende Einträge, auch zu Gesundheit und Finanzen, gehen dann an Anthropic. Dort werden sie in der Regel nach 30 Tagen gelöscht" />
          )}
        </div>

        <JoLimits />

        {offers.length > 0 && (
          <section>
            <h3>Modell für die nächste Frage</h3>
            <div className="ios-group" role="radiogroup" aria-label="Modell für die nächste Frage">
              <CheckRow name={group} label="Automatisch" hint="YO wählt in der üblichen Reihenfolge" checked={provider === 'auto'} disabled={disabled} onSelect={() => onProvider('auto')} />
              {offers.map(([id, label, model]) => (
                <CheckRow key={id} name={group} label={label} checked={provider === id} disabled={disabled} onSelect={() => onProvider(id)}
                  hint={provider === id
                    ? `Nur Fragetext und Antwortstil, kein LifeOS-Wissen oder Verlauf. Keine vertraulichen Angaben. Bis zu ${formatEur(state?.[id]?.maxEur ?? 0)} aus dem gemeinsamen Monatsbudget.`
                    : model} />
              ))}
            </div>
          </section>
        )}

        {!externalOnly && (
          <details className="ios-group jo-skills">
            <summary className="ios-row"><span><strong>Skills</strong><small>Gegenprüfung, Review, Kostencheck und mehr</small></span><ChevronRight size={18} aria-hidden /></summary>
            <p>Die Auswahl setzt nur den Namen vor deine Frage. „Idee:“ startet auch direkt eine Gegenprüfung.</p>
            <div className="jo-skills__list">
              {skills.map(item => (
                <button type="button" key={item.name} disabled={disabled || !canUseSkill(item.name)} onClick={() => onSkill(item.name)}>{item.name}</button>
              ))}
            </div>
            {stats.requests > 0 && <p>Dieser Chat · {stats.requests} Anfragen · {stats.replies} Modellantworten · {stats.fallback} ohne Modell · {formatEur(stats.cost)} erfasst</p>}
            {modelActivity(state?.turns ?? []).map(row => <p key={row.name}>{row.name} · {row.requests} Anfragen · {formatEur(row.cost)}</p>)}
          </details>
        )}
      </div>
    </>
  )
}
