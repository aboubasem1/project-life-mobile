import { criteria, reviewIdea, type IdeaReview } from '../../lib/ideaReview'
import { Field, LifeOsDisclosure } from './lifeosUi'

export function IdeaReviewPanel({ value = {}, onChange }: {
  value?: IdeaReview
  onChange: (value: IdeaReview) => void
}) {
  const { score, rated, checks, priority } = reviewIdea(value)
  const result = score === null ? `${rated}/7 bewertet` : `${score}/100${priority ? ' · ' + priority : ''}`
  function question(key: 'future' | 'feedback', label: string) {
    return <Field label={label}>
      <select value={value[key] ?? ''} onChange={event => onChange({ ...value, [key]: event.target.value || undefined })}>
        <option value="">Offen</option><option value="yes">Ja</option><option value="no">Nein</option>
      </select>
    </Field>
  }
  return <LifeOsDisclosure title={`Ideencheck · ${result}`}>
    <p className="field-hint">0 bedeutet sehr schwach, 5 sehr stark. Die Prozentwerte zeigen das Gewicht.</p>
    {criteria.map(([key, label, weight]) => (
      <Field key={key} label={`${label} · ${weight} %`}>
        <select value={value[key] ?? ''} onChange={event => onChange({
          ...value, [key]: event.target.value === '' ? undefined : Number(event.target.value),
        })}>
          <option value="">Offen</option>
          {[0, 1, 2, 3, 4, 5].map(n => <option key={n}>{n}</option>)}
        </select>
      </Field>
    ))}
    <h3>Prüffragen · {checks}/3</h3>
    {question('future', 'Wird die Idee wertvoller, wenn KI zehnmal leistungsfähiger wird?')}
    <Field label="Was lernen wir, selbst wenn die Idee scheitert?">
      <textarea rows={2} value={value.learning ?? ''} onChange={event => onChange({ ...value, learning: event.target.value })} />
    </Field>
    {question('feedback', 'Können wir innerhalb von 14 Tagen Kundenfeedback bekommen?')}
    <p role="status">{priority ? `Empfehlung ${priority} · ${score}/100 Punkte` : `${result} · ${10 - rated - checks} Angaben offen`}</p>
    <p className="field-hint">P1 ab 80 Punkten mit zweimal Ja, sonst P2 ab 60, darunter P3. Die Projektpriorität bleibt unverändert.</p>
  </LifeOsDisclosure>
}
