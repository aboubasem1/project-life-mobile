import { useEffect, useState } from 'react'
import { Check, Share2 } from 'lucide-react'
import type { DashboardEntry } from '../types/DashboardEntry'
import { shareText } from '../lib/share'
import { eveningPromptForDate } from '../lib/heatmap'
import { formatSleepHoursLabel, hoursBetweenTimes, macroProgress } from '../lib/healthMetrics'
import type { AppSettings } from '../lib/appSettings'
import { DateStrip } from '../components/DateStrip'
import { SectionTitle, SoftDurationInput, NumberField } from '../components/ui'
import { MOODS, SLEEP_QUALITY, SLEEP_DURATION_PRESETS } from '../lib/habitDefs'


export function CheckinView({
  entry,
  date,
  today,
  settings,
  onDateChange,
  onUpdate,
  showToast,
}: {
  entry: DashboardEntry
  date: string
  today: string
  settings: AppSettings
  onDateChange: (date: string) => void
  onUpdate: (patch: Partial<DashboardEntry>) => void
  showToast: (message: string) => void
}) {
  const [journal, setJournal] = useState(entry.journalText ?? '')

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setJournal(entry.journalText ?? '')
  }, [entry.date, entry.journalText])

  useEffect(() => {
    if (date > today) onDateChange(today)
  }, [date, today, onDateChange])

  const saveJournal = () => {
    onUpdate({ journalText: journal, journalDone: Boolean(journal.trim()) })
    showToast('Notiz gespeichert.')
  }

  return (
    <div className="view-stack">
      <DateStrip selected={date} today={today} maxDate={today} onChange={onDateChange} />
      <section className="page-intro">
        <div>
          <span className="eyebrow">Check-in</span>
          <h2>Kurz wahrnehmen, nicht bewerten.</h2>
          <p>Nur die Daten, die dir später wirklich helfen.</p>
        </div>
      </section>

      <div className="checkin-layout">
        <section className="card checkin-card">
          <SectionTitle eyebrow="Stimmung" title="Wie geht es dir?" />
          <div className="choice-grid choice-grid--mood">
            {MOODS.map(mood => (
              <button
                type="button"
                key={mood}
                className={entry.mood === mood ? 'choice-button is-active' : 'choice-button'}
                onClick={() => onUpdate({ mood })}
                aria-pressed={entry.mood === mood}
              >
                {mood}
              </button>
            ))}
          </div>
        </section>

        <section className="card checkin-card">
          <SectionTitle eyebrow="Erholung" title="Schlaf" />

          {/* Sleep quality */}
          <p className="field-hint" style={{ marginBottom: 8 }}>Qualität</p>
          <div className="choice-grid" style={{ marginBottom: 16 }}>
            {SLEEP_QUALITY.map(opt => (
              <button
                type="button"
                key={opt}
                className={entry.sleepQuality === opt ? 'choice-button is-active' : 'choice-button'}
                onClick={() => onUpdate({ sleepQuality: entry.sleepQuality === opt ? '' : opt })}
                aria-pressed={entry.sleepQuality === opt}
              >
                {opt}
              </button>
            ))}
          </div>

          {/* Sleep duration — CollectUI soft duration interaction */}
          <p className="field-hint" style={{ marginBottom: 8 }}>Bettzeit & Aufstehen</p>
          <div className="sleep-times">
            <label className="text-field">
              <span>Bett</span>
              <input
                type="time"
                value={entry.bedTime ?? ''}
                onChange={event => {
                  const bedTime = event.target.value || undefined
                  const wakeTime = entry.wakeTime
                  const hours = bedTime && wakeTime ? hoursBetweenTimes(bedTime, wakeTime) : null
                  onUpdate({
                    bedTime,
                    ...(hours !== null ? { sleepDuration: formatSleepHoursLabel(hours) } : {}),
                  })
                }}
              />
            </label>
            <label className="text-field">
              <span>Aufstehen</span>
              <input
                type="time"
                value={entry.wakeTime ?? ''}
                onChange={event => {
                  const wakeTime = event.target.value || undefined
                  const bedTime = entry.bedTime
                  const hours = bedTime && wakeTime ? hoursBetweenTimes(bedTime, wakeTime) : null
                  onUpdate({
                    wakeTime,
                    ...(hours !== null ? { sleepDuration: formatSleepHoursLabel(hours) } : {}),
                  })
                }}
              />
            </label>
          </div>

          <p className="field-hint" style={{ margin: '14px 0 8px' }}>Dauer</p>
          <SoftDurationInput
            value={entry.sleepDuration}
            onChange={next => onUpdate({ sleepDuration: next })}
          />
          <div className="choice-grid soft-duration-presets" style={{ marginTop: 10, marginBottom: 16 }}>
            {SLEEP_DURATION_PRESETS.map(opt => (
              <button
                type="button"
                key={opt}
                className={entry.sleepDuration === opt ? 'choice-button is-active' : 'choice-button'}
                onClick={() => onUpdate({ sleepDuration: entry.sleepDuration === opt ? '' : opt })}
                aria-pressed={entry.sleepDuration === opt}
              >
                {opt}
              </button>
            ))}
          </div>

          {/* Dreamed */}
          <p className="field-hint" style={{ marginBottom: 8 }}>Geträumt?</p>
          <div className="choice-grid" style={{ marginBottom: entry.dreamed ? 12 : 0 }}>
            {(['Ja', 'Nein'] as const).map(opt => {
              const active = opt === 'Ja' ? entry.dreamed === true : entry.dreamed === false
              return (
                <button
                  type="button"
                  key={opt}
                  className={active ? 'choice-button is-active' : 'choice-button'}
                  onClick={() => onUpdate({
                    dreamed: opt === 'Ja',
                    dreamQuality: opt === 'Nein' ? undefined : entry.dreamQuality,
                  })}
                  aria-pressed={active}
                >
                  {opt}
                </button>
              )
            })}
          </div>
          {entry.dreamed === true && (
            <div className="choice-grid">
              {(['Gut', 'Schlecht'] as const).map(opt => {
                const val = opt.toLowerCase() as 'gut' | 'schlecht'
                return (
                  <button
                    type="button"
                    key={opt}
                    className={entry.dreamQuality === val ? 'choice-button is-active' : 'choice-button'}
                    onClick={() => onUpdate({ dreamQuality: entry.dreamQuality === val ? undefined : val })}
                    aria-pressed={entry.dreamQuality === val}
                  >
                    {opt}
                  </button>
                )
              })}
            </div>
          )}
        </section>

        <section className="card checkin-card checkin-card--wide">
                <SectionTitle
                  eyebrow="Werte"
                  title="Körper & Fokus"
                />
                <div className="form-grid">
                  <NumberField
                    label="Gewicht"
                    value={entry.weightKg}
                    unit="kg"
                    step={0.1}
                    min={35}
                    max={200}
                    placeholder="z. B. 65,0"
                    onChange={weightKg => onUpdate({ weightKg })}
                  />
                  <NumberField
                    label="Protein"
                    value={entry.proteinGrams}
                    unit="g"
                    step={5}
                    min={0}
                    max={400}
                    placeholder="z. B. 140"
                    onChange={proteinGrams => onUpdate({
                      proteinGrams,
                      proteinReached: proteinGrams >= settings.proteinGoal,
                    })}
                  />
                  <NumberField
                    label="Kalorien"
                    value={entry.calories}
                    unit="kcal"
                    step={50}
                    min={0}
                    max={8000}
                    placeholder="z. B. 2400"
                    onChange={calories => onUpdate({
                      calories,
                      caloriesReached: calories >= settings.calorieGoal,
                    })}
                  />
                  <NumberField
                    label="Fett"
                    value={entry.fatGrams}
                    unit="g"
                    step={5}
                    min={0}
                    max={300}
                    placeholder="z. B. 70"
                    onChange={fatGrams => onUpdate({ fatGrams })}
                  />
                  <NumberField
                    label="Kohlenhydrate"
                    value={entry.carbsGrams}
                    unit="g"
                    step={5}
                    min={0}
                    max={800}
                    placeholder="z. B. 250"
                    onChange={carbsGrams => onUpdate({ carbsGrams })}
                  />
                  <NumberField
                    label="Ballaststoffe"
                    value={entry.fiberGrams}
                    unit="g"
                    step={1}
                    min={0}
                    max={100}
                    placeholder="z. B. 30"
                    onChange={fiberGrams => onUpdate({ fiberGrams })}
                  />
                  <NumberField
                    label="Wasser"
                    value={entry.waterLiters}
                    unit="L"
                    step={0.1}
                    min={0}
                    max={8}
                    placeholder="z. B. 2,5"
                    onChange={waterLiters => onUpdate({ waterLiters })}
                  />
                  <NumberField
                    label="Schritte"
                    value={entry.steps}
                    step={500}
                    min={0}
                    max={100000}
                    placeholder="z. B. 8000"
                    onChange={steps => onUpdate({ steps })}
                  />
                </div>
                <div className="macro-rings" aria-label="Tagesziele">
                  {[
                    { label: 'Protein', value: entry.proteinGrams, goal: settings.proteinGoal, unit: 'g' },
                    { label: 'Kalorien', value: entry.calories, goal: settings.calorieGoal, unit: 'kcal' },
                    { label: 'Fett', value: entry.fatGrams, goal: settings.fatGoal, unit: 'g' },
                    { label: 'KH', value: entry.carbsGrams, goal: settings.carbsGoal, unit: 'g' },
                    { label: 'Faser', value: entry.fiberGrams, goal: settings.fiberGoal, unit: 'g' },
                    { label: 'Wasser', value: entry.waterLiters, goal: 2.5, unit: 'L' },
                  ].map(ring => {
                    const percent = macroProgress(ring.value, ring.goal)
                    return (
                      <div className="macro-ring" key={ring.label}>
                        <strong>{percent}%</strong>
                        <small>{ring.label}</small>
                        <small>{ring.value || 0} / {ring.goal} {ring.unit}</small>
                      </div>
                    )
                  })}
                </div>
        </section>

        <section className="card checkin-card checkin-card--wide">
          <SectionTitle eyebrow="Abschluss" title="Eine kurze Notiz" />
          <textarea
            className="journal-field"
            value={journal}
            onChange={event => setJournal(event.target.value)}
            placeholder={eveningPromptForDate(date)}
            rows={6}
            maxLength={2000}
          />
          <div className="form-actions">
            <span>{journal.length}/2000</span>
            <button
              type="button"
              className="secondary-button"
              disabled={!journal.trim()}
              onClick={async () => {
                const result = await shareText({
                  title: 'Life OS Notiz',
                  text: journal.trim(),
                })
                if (result === 'shared') showToast('Share Sheet geöffnet — z. B. Notizen.')
                else if (result === 'copied') showToast('Notiz kopiert.')
                else showToast('Teilen nicht verfügbar.')
              }}
            >
              <Share2 size={17} /> Teilen
            </button>
            <button type="button" className="primary-button" onClick={saveJournal}>
              <Check size={17} /> Notiz speichern
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
