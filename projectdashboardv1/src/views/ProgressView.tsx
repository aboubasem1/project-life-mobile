import { useState } from 'react'
import type { CSSProperties } from 'react'
import { ArrowDownRight, ArrowUpRight, Coffee, Dumbbell, Focus, Sparkles } from 'lucide-react'
import { createDefaultEntry } from '../types/DashboardEntry'
import type { DashboardEntry, HabitKey } from '../types/DashboardEntry'
import { WeightSparkline } from '../components/WeightSparkline'
import { buildWeekInsights } from '../lib/insights'
import { calculateScore, calculateStreakForHabit, getScoreBreakdown } from '../lib/score'
import { calculateHabitStrength, habitStrengthLabel } from '../lib/habitStrength'
import { buildYearHeatmap } from '../lib/heatmap'
import { buildWeeklyReview, buildWeightSeries } from '../lib/weeklyReview'
import { averageSleepHours, buildWeightInsights } from '../lib/healthMetrics'
import { levelProgress, loadXP, xpToNextLevel } from '../lib/xp-store'
import { loadBodyMeasurements } from '../lib/bodyMeasurement'
import { HabitDetailSheet } from '../components/HabitDetailSheet'
import { moodHabitLine } from '../lib/moodHabit'
import { addDays, clampNumber, formatShortDate, plural, formatShortWeekday } from '../lib/appDates'
import { DAILY_HABITS, levelName } from '../lib/habitDefs'
import { SectionTitle } from '../components/ui'
import { MonthCalendar } from '../components/MonthCalendar'


export function ProgressView({
  entries,
  today,
  selectedDate,
  scoreGoals,
  heightCm,
  areaGlance,
  labClassName = '',
  onSelectDate,
}: {
  entries: DashboardEntry[]
  today: string
  selectedDate: string
  scoreGoals: { proteinGoal: number; activeHabits: string[] }
  heightCm: number
  areaGlance?: ReadonlyArray<{ key: string; name: string; count: number }>
  labClassName?: string
  onSelectDate: (date: string) => void
}) {
  const [habitDetail, setHabitDetail] = useState<{ key: HabitKey; label: string } | null>(null)
  const moodLine = moodHabitLine(entries, today, scoreGoals.activeHabits)
  const lastSeven = Array.from({ length: 7 }, (_, index) => addDays(today, index - 6)).map(date => {
    const entry = entries.find(item => item.date === date) ?? createDefaultEntry(date)
    return { date, score: clampNumber(calculateScore(entry, scoreGoals), 0, 100), entry }
  })
  const recordedDates = new Set(entries.filter(item => !item.dayShield).map(item => item.date))
  const scoredSeven = lastSeven.filter(item => recordedDates.has(item.date))
  const average = scoredSeven.length === 0
    ? 0
    : Math.round(scoredSeven.reduce((sum, item) => sum + item.score, 0) / scoredSeven.length)
  const best = Math.max(0, ...scoredSeven.map(item => item.score))
  const previousSeven = Array.from({ length: 7 }, (_, index) => addDays(today, index - 13)).filter(date => recordedDates.has(date)).map(date => {
    const entry = entries.find(item => item.date === date) ?? createDefaultEntry(date)
    return clampNumber(calculateScore(entry, scoreGoals), 0, 100)
  })
  const previousAverage = previousSeven.length === 0 ? 0 : Math.round(previousSeven.reduce((sum, value) => sum + value, 0) / previousSeven.length)
  const weekDelta = average - previousAverage
  const insights = buildWeekInsights(entries, today)

  const xp = loadXP()

  const movementStreak = (() => {
    const sorted = [...entries].sort((a, b) => b.date.localeCompare(a.date))
    let count = 0
    for (const entry of sorted) {
      if (entry.pushupsDone || entry.squatsDone) count += 1
      else break
    }
    return count
  })()

  const habitStats = [
    { label: 'Proteinshake', count: lastSeven.filter(item => item.entry.proteinShake).length, streak: calculateStreakForHabit(entries, 'proteinShake'), icon: Coffee },
    { label: 'Dankbarkeit', count: lastSeven.filter(item => item.entry.gratitudeDone).length, streak: calculateStreakForHabit(entries, 'gratitudeDone'), icon: Sparkles },
    { label: 'Fokus', count: lastSeven.filter(item => item.entry.focusDone).length, streak: calculateStreakForHabit(entries, 'focusDone'), icon: Focus },
    { label: 'Bewegung', count: lastSeven.filter(item => item.entry.pushupsDone || item.entry.squatsDone).length, streak: movementStreak, icon: Dumbbell },
  ]

  const todayEntry = entries.find(item => item.date === today) ?? createDefaultEntry(today)
  const energyLabel = (value: DashboardEntry['energyLevel']) => (
    value === 'low' ? 'Niedrig' : value === 'okay' ? 'Okay' : value === 'high' ? 'Gut' : '—'
  )
  const breakdown = getScoreBreakdown(todayEntry, scoreGoals)
  const heatmap = buildYearHeatmap(entries, today, e => (
    e.dayShield ? 20 : calculateScore(e, scoreGoals)
  ))
  const review = buildWeeklyReview(entries, today, scoreGoals)
  const weightSeries = buildWeightSeries(entries, today, 30, loadBodyMeasurements())
  const weightInsights = buildWeightInsights(entries, today, heightCm)
  const sleepAvg = averageSleepHours(entries, today, 7)
  const strengthStats = (['proteinShake', 'gratitudeDone', 'focusDone', 'breathingDone'] as const).map(key => {
    const strength = calculateHabitStrength(entries, key, today)
    const habit = DAILY_HABITS.find(item => item.id === key)
    return {
      key,
      label: habit?.label ?? key,
      icon: habit?.icon ?? Sparkles,
      strength: strength.strength,
      strengthLabel: habitStrengthLabel(strength.strength),
      neverMissTwiceOk: strength.neverMissTwiceOk,
      streak: calculateStreakForHabit(entries, key),
    }
  })

  return (
    <div className={`view-stack lab-page ${labClassName}`.trim()}>
      <section className="page-intro lab-intro">
        <div>
          <span className="eyebrow">{areaGlance ? 'Übersicht' : 'Lab'}</span>
          <h2>{areaGlance ? 'Bereiche und Stats' : 'Muster sehen. Klarer steuern.'}</h2>
          <p>{areaGlance ? 'Die Bereiche im Blick, darunter die Woche.' : 'Signale, Trends und Plan an einem Ort — ohne doppelte Eingaben.'}</p>
        </div>
      </section>

      {areaGlance && areaGlance.length > 0 && (
        <section className="card" aria-labelledby="area-glance-title">
          <SectionTitle eyebrow="Bereiche" title="Überblick" />
          <div className="kpi-grid">
            {areaGlance.map(area => (
              <div className="kpi-card" key={area.key}>
                <span>{area.name}</span>
                <strong>{area.count}</strong>
                <small>{area.count === 1 ? 'Eintrag' : 'Einträge'}</small>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="lab-status" aria-labelledby="lab-status-title">
        <div className="lab-status__head">
          <div>
            <span className="eyebrow">Heute</span>
            <h3 id="lab-status-title">Deine Signale</h3>
          </div>
          <span className="lab-status__date">{formatShortDate(today)}</span>
        </div>
        <div className="lab-status__grid">
          <div><span>Stimmung</span><strong>{todayEntry.mood || '—'}</strong></div>
          <div><span>Erholung</span><strong>{todayEntry.sleepQuality || '—'}</strong></div>
          <div><span>Morgenenergie</span><strong>{energyLabel(todayEntry.energyLevel)}</strong></div>
          <div><span>Abendenergie</span><strong>{energyLabel(todayEntry.eveningGate?.energyLevel)}</strong></div>
        </div>
      </section>

      <div className="kpi-grid">
        <div className="kpi-card kpi-card--trend">
          <span>Wochenschnitt</span>
          <div className="kpi-card__value-row">
            <strong>{scoredSeven.length ? `${average}%` : '—'}</strong>
            {scoredSeven.length > 0 && previousSeven.length > 0 && weekDelta !== 0 && (
              <span className={weekDelta > 0 ? 'trend-chip trend-chip--up' : 'trend-chip trend-chip--down'}>
                {weekDelta > 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
                {Math.abs(weekDelta)}%
              </span>
            )}
          </div>
          <div className="kpi-progress" aria-hidden="true"><span style={{ width: `${average}%` }} /></div>
          <small>{previousSeven.length ? `Vorwoche ${previousAverage}%` : 'Keine Einträge in der Vorwoche'}</small>
        </div>
        <div className="kpi-card">
          <span>Bester Tag</span>
          <strong>{scoredSeven.length ? `${best}%` : '—'}</strong>
          <div className="kpi-progress" aria-hidden="true"><span style={{ width: `${best}%` }} /></div>
          <small>diese Woche</small>
        </div>
        <div className="kpi-card"><span>Rhythmus</span><strong>{xp.streakDays}</strong><small>{plural(xp.streakDays, 'Tag', 'Tage')} · {levelName(xp.level)}</small></div>
      </div>

      <MonthCalendar
        today={today}
        selected={selectedDate}
        entries={entries}
        scoreGoals={scoreGoals}
        onSelect={onSelectDate}
      />

      <section className={`card weekly-review-card${review.isReviewDay ? ' is-review-day' : ''}`}>
        <SectionTitle
          eyebrow={review.isReviewDay ? 'Ritual · So / Mo' : 'Woche'}
          title="Weekly Review"
        />
        <p className="field-hint" style={{ marginTop: -8, marginBottom: 12 }}>
          {review.weekLabel} · {scoredSeven.length ? `Schnitt ${average}%` : 'Noch keine Einträge'}
          {review.bestScore > 0 ? ` · Best ${review.bestDay} (${review.bestScore}%)` : ''}
        </p>
        <div className="weekly-review-grid">
          <div className="weekly-review-block">
            <span className="eyebrow">Win</span>
            <p>{review.win}</p>
          </div>
          <div className="weekly-review-block">
            <span className="eyebrow">Behalten</span>
            <p>{review.keep}</p>
          </div>
        </div>
        <div className="weekly-review-anchors">
          <span className="eyebrow">Nächste Woche</span>
          <ul>
            {review.nextAnchors.map(item => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className="card insight-card">
        <SectionTitle eyebrow="Muster" title="Was die Woche dir sagt" />
        <div className="insight-list">
          {moodLine && (
            <div className="insight-row">
              <strong>Stimmung × Habit</strong>
              <p>{moodLine.text}</p>
            </div>
          )}
          {insights.map(insight => (
            <div className="insight-row" key={insight.id}>
              <strong>{insight.title}</strong>
              <p>{insight.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="card heatmap-card">
        <SectionTitle eyebrow="Jahr" title="Beitrag ohne Streak-Druck" />
        <p className="field-hint" style={{ marginTop: -8, marginBottom: 14 }}>
          Helle Felder sind ruhige Tage — kein Reset, nur Rhythmus.
        </p>
        <div className="year-heatmap" role="img" aria-label="Jahres-Heatmap der Tages-Scores">
          {heatmap.map(cell => (
            <span
              key={cell.date}
              className={`year-heatmap__cell level-${cell.level}`}
              title={`${cell.date}: ${cell.score}%`}
            />
          ))}
        </div>
        <div className="year-heatmap__legend">
          <span>Weniger</span>
          <span className="year-heatmap__cell level-0" />
          <span className="year-heatmap__cell level-1" />
          <span className="year-heatmap__cell level-2" />
          <span className="year-heatmap__cell level-3" />
          <span className="year-heatmap__cell level-4" />
          <span>Mehr</span>
        </div>
      </section>

      <section className="card">
        <SectionTitle eyebrow="Stärke" title="Habit Strength" />
        <div className="strength-list">
          {entries.length === 0 && <p>Noch keine Einträge</p>}
          {entries.length > 0 && strengthStats.map(item => {
            const Icon = item.icon
            return (
              <button
                type="button"
                className="strength-row strength-row--button"
                key={item.key}
                onClick={() => setHabitDetail({ key: item.key, label: item.label })}
              >
                <span className="soft-icon"><Icon size={16} /></span>
                <div>
                  <strong>{item.label}</strong>
                  <span>
                    {item.strengthLabel} · {item.strength}%
                    {item.neverMissTwiceOk ? ' · Nie 2× hintereinander' : ''}
                  </span>
                </div>
                <div className="mini-progress" aria-hidden="true">
                  <span style={{ width: `${item.strength}%` }} />
                </div>
              </button>
            )
          })}
        </div>
      </section>

      <section className="card weight-spark-card">
        <SectionTitle eyebrow="Körper" title="Gewicht · 30 Tage" />
        <WeightSparkline points={weightSeries} insights={weightInsights} />
      </section>

      <section className="card">
        <SectionTitle eyebrow="Schlaf" title="Wochenrhythmus" />
        <div className="sleep-week-summary">
          <div>
            <strong>{sleepAvg !== null ? `${sleepAvg}h` : '—'}</strong>
            <span>Schnitt · 7 Tage</span>
          </div>
          <p className="field-hint">
            Bettzeit und Aufstehen werden im Morning Gate zusammengeführt.
          </p>
        </div>
      </section>

      <div className="progress-layout">
        <section className="card chart-card">
          <SectionTitle eyebrow="Woche" title="Tagesverlauf" />
          <div className="bar-chart" role="img" aria-label="Tageswerte der letzten sieben Tage">
            {lastSeven.map(item => (
              <div className="bar-column" key={item.date}>
                <span className="bar-value">{item.score}</span>
                <div className="bar-track">
                  <span style={{ height: `${Math.max(item.score, 4)}%` }} />
                </div>
                <strong>{formatShortWeekday(item.date)}</strong>
                <small>{formatShortDate(item.date)}</small>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <SectionTitle eyebrow="Rhythmus" title="Habit-Wochen" />
          <div className="rhythm-list">
            {habitStats.map(item => {
              const Icon = item.icon
              return (
                <div className="rhythm-row" key={item.label}>
                  <div className="rhythm-row__icon"><Icon size={18} /></div>
                  <div>
                    <strong>{item.label}</strong>
                    <span>{item.count}/7 diese Woche · Streak {item.streak}</span>
                  </div>
                  <div className="radial-mini" style={{ '--value': `${(item.count / 7) * 360}deg` } as CSSProperties}>
                    <span>{item.count}</span>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </div>

      <section className="card">
        <SectionTitle eyebrow="Gamification" title="Level & Fortschritt" />
        <div className="progress-ring-wrap">
          <div>
            <div className="prog-label">Level {xp.level} · {levelName(xp.level)}</div>
            <div className="prog-sub">{xp.totalXP} XP gesamt</div>
          </div>
          <div className="prog-num">{levelProgress(xp)}%</div>
        </div>
        <div className="mini-progress" aria-hidden="true">
          <span style={{ width: `${levelProgress(xp)}%` }} />
        </div>
        <p className="level-caption">
          Noch {xpToNextLevel(xp)} XP bis Level {xp.level + 1}
          {xp.streakDays > 0 ? ` · ${xp.streakDays} ${plural(xp.streakDays, 'Tag', 'Tage')} Serie (Score ≥ 50)` : ''}
        </p>
      </section>

      <section className="card">
        <SectionTitle eyebrow="Heute" title="Score im Detail" />
        <div className="breakdown-list">
          {breakdown.map(category => (
            <div className="breakdown-row" key={category.category}>
              <div className="breakdown-row__head">
                <strong>{category.category}</strong>
                <span>{category.achieved} / {category.max}</span>
              </div>
              <div className="mini-progress" aria-hidden="true">
                <span style={{ width: `${category.max ? Math.round((category.achieved / category.max) * 100) : 0}%` }} />
              </div>
            </div>
          ))}
        </div>
      </section>
      {habitDetail && (
        <HabitDetailSheet
          habitKey={habitDetail.key}
          label={habitDetail.label}
          entries={entries}
          today={today}
          onClose={() => setHabitDetail(null)}
        />
      )}
    </div>
  )
}
