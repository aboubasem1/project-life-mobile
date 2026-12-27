import type { HabitKey } from '../types/DashboardEntry'
import { formatSleepHoursLabel, hoursBetweenTimes } from '../lib/healthMetrics'
import {
  FULLSCREEN_STEP_IDS,
  commitmentFingerprint,
  createTimerState,
  gratitudeStatements,
  medicationDoseOptions,
  morningRitualMeta,
  patchRitualProgress,
  personalGratitudeLines,
  reopenRitualStep,
  resolveCommitment,
  saveMorningGateSkip,
  saveMorningRitualProgress,
  goalTravelPercent,
  checkinResolution,
} from '../lib/morningGate'
import { MorningGate } from '../components/MorningGate'
import { morningGateDailyKeys } from '../lib/dailyFlow'
import {
  buildDailyWeightPoints,
  buildWeightDailyStat,
  formatKgDelta,
  loadBodyMeasurements,
  saveBodyMeasurements,
  selectTodayWeight,
  upsertManualDayWeight,
} from '../lib/bodyMeasurement'
import { isHabitKey } from '../lib/habitKinds'
import { appendDailyEvent, createRitualStepEvent } from '../lib/dailyEvents'
import { isMedicationTakenToday } from '../lib/lab/state'
import { DAILY_HABITS } from '../lib/habitDefs'
import type { AppController } from './useApp'

export function MorningGateLayer({ app }: { app: AppController }) {
  const {
    entries, settings, setSettings, dashboardPlus, setDashboardPlus, setSettingsOpen, toast,
    gatePreview, setGatePreview, previewIndex, setPreviewIndex, setGateBypass, setGateSkipped,
    gateFinale, setGateFinale, setReviewStep, setBodyMeasurementTick, ritualProgress,
    setRitualProgress, lifeOs, today, entry, anchors, anchorsDone, habitsDueToday, ritualSteps,
    ritualStep, showMorningGate, settleMorningStep, syncMorningEssentials, showToast, updateEntry,
    toggleAnchor, navigateTo,
  } = app

  return (
    <>
      {showMorningGate && (ritualStep || gateFinale) && (
        <MorningGate
          xpMessage={toast?.isXP ? toast.message : undefined}
          key={gateFinale ? 'finale' : (ritualStep ?? 'gate')}
          step={ritualStep ?? 'letsGo'}
          finale={gateFinale}
          stepIndex={gatePreview ? previewIndex : Math.max(0, ritualStep ? ritualSteps.indexOf(ritualStep) : ritualSteps.length)}
          stepCount={Math.max(1, ritualSteps.length)}
          steps={ritualSteps.map(id => ({ id, label: morningRitualMeta(id, settings.morningRitual).label }))}
          doneSteps={ritualProgress.done}
          skippedSteps={ritualProgress.skipped}
          name={settings.name}
          medications={dashboardPlus.medications.map(item => ({
            id: item.id,
            name: item.name,
            dosage: item.dosage,
            time: item.time,
            taken: isMedicationTakenToday(item, today),
            skipped: ritualProgress.medsSkipped.includes(item.id),
            doseOptions: medicationDoseOptions(item),
            selectedDose: item.selectedDoseDate === today ? item.selectedDose : undefined,
          }))}
          supplements={dashboardPlus.supplements.map(item => ({
            id: item.id,
            name: item.name,
            detail: [item.brand, item.dailyUse > 0 ? `${item.dailyUse} ${item.dailyUnit}` : ''].filter(Boolean).join(' · ') || undefined,
            taken: ritualProgress.supplementsTaken.includes(item.id),
            skipped: ritualProgress.supplementsSkipped.includes(item.id),
          }))}
          dailies={[
            ...morningGateDailyKeys({ habitKeys: habitsDueToday, ritualSteps }).map(id => ({
              id,
              label: DAILY_HABITS.find(habit => habit.id === id)?.label ?? id,
              done: Boolean(entry[id as HabitKey]),
              skipped: ritualProgress.dailiesSkipped.includes(id),
            })),
            ...(ritualSteps.includes('todos') ? [] : anchors.flatMap((title, index) => {
              const id = `anchor:${index}`
              if (anchorsDone[index] || ritualProgress.dailiesSkipped.includes(id)) return []
              return [{ id, label: title, done: false, skipped: false }]
            })),
          ]}
          proteinShake={Boolean(entry.proteinShake)}
          shakeStatus={ritualProgress.shakeStatus}
          gratitudeLines={gratitudeStatements(settings.morningRitual.gratitudeText, personalGratitudeLines(lifeOs.state.knowledge.map(item => ({
            id: item.id,
            title: item.title,
            content: item.content,
            tags: item.tags,
          }))))}
          gratitudeCursor={ritualProgress.gratitudeIndex}
          commitment={resolveCommitment({
            configuredText: settings.morningRitual.commitmentText,
            linkedDocumentId: settings.morningRitual.commitmentDocumentId,
            documents: lifeOs.state.knowledge.map(item => ({
              id: item.id,
              title: item.title,
              content: item.content,
              tags: item.tags,
            })),
          })}
          goals={dashboardPlus.goals
            .filter(goal => goal.status !== 'paused' && goal.status !== 'done' && goal.status !== 'dropped')
            .slice(0, 3)
            .map(goal => ({ id: goal.id, title: goal.title }))}
          weight={(() => {
            const measurements = loadBodyMeasurements()
            const todayWeight = selectTodayWeight({ date: today, entry, measurements })
            const points = buildDailyWeightPoints(entries, measurements)
            const stat = buildWeightDailyStat(points, today, today, settings.weightGoalKg, settings.weightStartKg)
            const recent = points.filter(point => point.date <= today).slice(-7)
            const min = recent.length ? Math.min(...recent.map(point => point.kg)) : 0
            const max = recent.length ? Math.max(...recent.map(point => point.kg)) : 1
            const span = max - min || 1
            const current = todayWeight?.value ?? null
            const progress = current != null && stat.startKg != null && stat.goalKg != null
              ? goalTravelPercent(current, stat.startKg, stat.goalKg)
              : null
            const shift = (date: string, days: number) => {
              const next = new Date(`${date}T12:00:00`)
              next.setDate(next.getDate() + days)
              const month = String(next.getMonth() + 1).padStart(2, '0')
              const day = String(next.getDate()).padStart(2, '0')
              return `${next.getFullYear()}-${month}-${day}`
            }
            const logged = new Set(points.filter(point => point.date >= shift(today, -6) && point.date <= today).map(point => point.date)).size
            const remaining = current != null && stat.goalKg != null ? Math.round((stat.goalKg - current) * 10) / 10 : null
            const imported = todayWeight != null && todayWeight.source !== 'manual'
            return {
              todayKg: current,
              imported,
              sourceLabel: todayWeight?.source === 'fitdays'
                ? 'Bitfit'
                : todayWeight?.source === 'apple_health' || todayWeight?.source === 'hook'
                  ? 'Health-Sync'
                  : todayWeight?.source === 'manual'
                    ? 'Manuell'
                    : null,
              deltaLabel: todayWeight && stat.deltaYesterday != null && !stat.isCarriedForward
                ? `${formatKgDelta(stat.deltaYesterday)} ${stat.comparedToYesterday ? 'seit gestern' : 'zur letzten Messung'}`
                : null,
              goalKg: stat.goalKg,
              startKg: stat.startKg,
              progress,
              remainingLabel: remaining == null ? null : remaining === 0 ? 'Ziel erreicht' : `Noch ${Math.abs(remaining).toFixed(1)} kg bis zum Ziel`,
              trendLabel: stat.delta7 != null ? `${formatKgDelta(stat.delta7)} in 7 Tagen` : null,
              consistencyLabel: logged > 0 ? `${logged} von 7 Tagen gewogen` : null,
              points: recent.length > 1 ? recent.map(point => 20 + ((point.kg - min) / span) * 80) : [],
            }
          })()}
          coldSeconds={settings.morningRitual.coldSeconds}
          coldTimer={ritualProgress.coldTimer}
          winnerLine={settings.morningRitual.stepRules.winnerPose}
          mood={entry.mood}
          sleepQuality={entry.sleepQuality}
          sleepDuration={entry.sleepDuration}
          dreamed={entry.dreamed}
          suggestedSleep={entry.sleepDuration || (entry.bedTime && entry.wakeTime && hoursBetweenTimes(entry.bedTime, entry.wakeTime) != null
            ? formatSleepHoursLabel(hoursBetweenTimes(entry.bedTime, entry.wakeTime) ?? 0)
            : undefined)}
          checkinSkipped={ritualProgress.checkinSkipped}
          config={settings.morningRitual}
          anchors={anchors}
          anchorsDone={anchorsDone}
          pushups={ritualProgress.pushups}
          ko={ritualProgress.ko}
          selfcareChecked={ritualProgress.selfcareChecked}
          summary={(() => {
            const gateIds = ritualSteps.filter(id => FULLSCREEN_STEP_IDS.includes(id))
            const completed: string[] = []
            const skipped: string[] = []
            for (const id of gateIds) {
              const label = morningRitualMeta(id, settings.morningRitual).label
              if (ritualProgress.skipped.includes(id)) skipped.push(label)
              else if (ritualProgress.done.includes(id)) completed.push(label)
            }
            const health: string[] = []
            if (entry.mood) health.push(`Stimmung ${entry.mood}`)
            if (entry.weightKg > 0) health.push(`${entry.weightKg} kg`)
            const takenNames = dashboardPlus.medications.filter(item => isMedicationTakenToday(item, today)).map(item => item.name).filter(Boolean)
            if (takenNames.length > 0) health.push(takenNames.join(', '))
            if (entry.proteinShake) health.push(settings.morningRitual.shakeMeal.label)
            if (ritualProgress.supplementsTaken.length > 0) health.push(`${ritualProgress.supplementsTaken.length} Supplements`)
            if (entry.coldShower) health.push('Kalte Dusche')
            if (entry.winnerModeDone) health.push('Winner Mode')
            if (ritualProgress.commitment) health.push('Verbindlichkeit')
            return { completed, skipped, health }
          })()}
          onHeadRecovery={patch => {
            const nextEntry = { ...entry, ...patch }
            updateEntry(patch, 'morning_gate')
            const resolution = checkinResolution({
              mood: nextEntry.mood,
              sleepQuality: nextEntry.sleepQuality,
              sleepDuration: nextEntry.sleepDuration,
              dreamed: nextEntry.dreamed,
              skipped: ritualProgress.checkinSkipped,
            })
            if (resolution === 'pending') return
            settleMorningStep(ritualProgress, 'headRecovery', resolution === 'completed' ? 'done' : 'skipped', {
              headRecoveryDone: resolution === 'completed',
            })
          }}
          onSkipCheckin={id => {
            const skipped = ritualProgress.checkinSkipped.includes(id)
              ? ritualProgress.checkinSkipped
              : [...ritualProgress.checkinSkipped, id]
            const next = patchRitualProgress(ritualProgress, { checkinSkipped: skipped })
            const resolution = checkinResolution({
              mood: entry.mood,
              sleepQuality: entry.sleepQuality,
              sleepDuration: entry.sleepDuration,
              dreamed: entry.dreamed,
              skipped,
            })
            if (resolution === 'pending') {
              setRitualProgress(next)
              return
            }
            settleMorningStep(next, 'headRecovery', resolution === 'completed' ? 'done' : 'skipped', {
              headRecoveryDone: resolution === 'completed',
            })
          }}
          onToggleMed={id => {
            const medication = dashboardPlus.medications.find(item => item.id === id)
            if (!medication) return
            const doses = medicationDoseOptions(medication)
            const selected = medication.selectedDoseDate === today ? medication.selectedDose : undefined
            const markingTaken = !isMedicationTakenToday(medication, today)
            if (markingTaken && doses.length > 1 && !selected) {
              showToast('Erst die hinterlegte Dosis wählen.')
              return
            }
            setDashboardPlus(current => ({
              ...current,
              medications: current.medications.map(item => {
                if (item.id !== id) return item
                const taken = isMedicationTakenToday(item, today)
                return {
                  ...item,
                  takenDate: taken ? undefined : today,
                  taken: !taken,
                  ...(markingTaken && (selected || doses.length === 1)
                    ? { selectedDose: selected || doses[0], selectedDoseDate: today }
                    : {}),
                }
              }),
            }))
            appendDailyEvent(createRitualStepEvent({
              date: today,
              stepId: 'medsShake',
              status: 'updated',
              details: { medicationId: id, taken: markingTaken },
            }))
            syncMorningEssentials(ritualProgress, { takenMedIds: markingTaken ? [id] : [] })
          }}
          onSelectDose={(id, dose) => {
            setDashboardPlus(current => ({
              ...current,
              medications: current.medications.map(item => (
                item.id === id ? { ...item, selectedDose: dose, selectedDoseDate: today } : item
              )),
            }))
          }}
          onSkipMed={id => {
            const next = patchRitualProgress(ritualProgress, {
              medsSkipped: ritualProgress.medsSkipped.includes(id) ? ritualProgress.medsSkipped : [...ritualProgress.medsSkipped, id],
            })
            syncMorningEssentials(next)
          }}
          onConfirmAllPendingMeds={() => {
            const eligible = dashboardPlus.medications.filter(item => {
              if (isMedicationTakenToday(item, today) || ritualProgress.medsSkipped.includes(item.id)) return false
              const doses = medicationDoseOptions(item)
              const selected = item.selectedDoseDate === today ? item.selectedDose : undefined
              return doses.length <= 1 || Boolean(selected)
            })
            if (eligible.length === 0) {
              showToast('Keine Dosis zum Bestätigen ausgewählt.')
              return
            }
            const ids = new Set(eligible.map(item => item.id))
            setDashboardPlus(current => ({
              ...current,
              medications: current.medications.map(item => {
                if (!ids.has(item.id)) return item
                const doses = medicationDoseOptions(item)
                const selected = item.selectedDoseDate === today ? item.selectedDose : undefined
                return {
                  ...item,
                  taken: true,
                  takenDate: today,
                  selectedDose: selected || doses[0],
                  selectedDoseDate: today,
                }
              }),
            }))
            syncMorningEssentials(ritualProgress, { takenMedIds: [...ids] })
          }}
          onToggleSupplement={id => {
            const taken = ritualProgress.supplementsTaken.includes(id)
              ? ritualProgress.supplementsTaken.filter(item => item !== id)
              : [...ritualProgress.supplementsTaken, id]
            const next = patchRitualProgress(ritualProgress, {
              supplementsTaken: taken,
              supplementsSkipped: ritualProgress.supplementsSkipped.filter(item => item !== id),
            })
            syncMorningEssentials(next)
          }}
          onSkipSupplement={id => {
            const next = patchRitualProgress(ritualProgress, {
              supplementsSkipped: ritualProgress.supplementsSkipped.includes(id)
                ? ritualProgress.supplementsSkipped
                : [...ritualProgress.supplementsSkipped, id],
              supplementsTaken: ritualProgress.supplementsTaken.filter(item => item !== id),
            })
            syncMorningEssentials(next)
          }}
          onConfirmAllSupplements={() => {
            const ids = dashboardPlus.supplements
              .map(item => item.id)
              .filter(id => !ritualProgress.supplementsSkipped.includes(id))
            const next = patchRitualProgress(ritualProgress, {
              supplementsTaken: [...new Set([...ritualProgress.supplementsTaken, ...ids])],
            })
            syncMorningEssentials(next)
          }}
          onShakeChoice={choice => {
            if (choice === 'taken') {
              updateEntry({ proteinShake: true }, 'morning_gate')
              const next = patchRitualProgress(ritualProgress, { shakeStatus: 'taken' })
              syncMorningEssentials(next, { shakeTaken: true })
              return
            }
            const next = patchRitualProgress(ritualProgress, { shakeStatus: choice === 'skipped' ? 'skipped' : 'later' })
            syncMorningEssentials(next, { shakeTaken: Boolean(entry.proteinShake) })
          }}
          onToggleDaily={id => {
            if (id.startsWith('anchor:')) toggleAnchor(Number(id.slice(7)))
            else if (isHabitKey(id) && !entry[id]) updateEntry({ [id]: true }, 'morning_gate')
            const next = patchRitualProgress(ritualProgress, {
              dailiesConfirmed: [...new Set([...ritualProgress.dailiesConfirmed, id])],
              dailiesSkipped: ritualProgress.dailiesSkipped.filter(item => item !== id),
            })
            syncMorningEssentials(next, { doneDailyIds: [id] })
          }}
          onSkipDaily={id => {
            const next = patchRitualProgress(ritualProgress, {
              dailiesSkipped: ritualProgress.dailiesSkipped.includes(id)
                ? ritualProgress.dailiesSkipped
                : [...ritualProgress.dailiesSkipped, id],
            })
            syncMorningEssentials(next)
          }}
          onGratitudeResult={(index, outcome) => {
            const confirmed = outcome === 'confirmed'
              ? [...new Set([...ritualProgress.gratitudeConfirmed, index])]
              : ritualProgress.gratitudeConfirmed
            const skippedLines = outcome === 'skipped'
              ? [...new Set([...ritualProgress.gratitudeSkipped, index])]
              : ritualProgress.gratitudeSkipped
            const lines = gratitudeStatements(settings.morningRitual.gratitudeText, personalGratitudeLines(lifeOs.state.knowledge.map(item => ({
              id: item.id,
              title: item.title,
              content: item.content,
              tags: item.tags,
            }))))
            const next = patchRitualProgress(ritualProgress, {
              gratitudeConfirmed: confirmed,
              gratitudeSkipped: skippedLines,
              gratitudeIndex: index + 1,
            })
            if (index + 1 < lines.length) {
              setRitualProgress(next)
              return
            }
            if (skippedLines.length === 0) {
              if (!entry.gratitudeDone) {
                const time = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' }).format(new Date())
                const line = `${time} — Dankbarkeit gesprochen`
                updateEntry({
                  gratitudeDone: true,
                  journalText: entry.journalText ? `${entry.journalText}\n${line}` : line,
                }, 'morning_gate')
              }
              settleMorningStep(next, 'gratitude', 'done', { gratitudeDone: true })
              return
            }
            settleMorningStep(next, 'gratitude', 'skipped')
          }}
          onConfirmCommitment={text => {
            const resolved = text?.trim()
              ? { text: text.trim(), documentId: undefined, imported: false }
              : resolveCommitment({
                configuredText: settings.morningRitual.commitmentText,
                linkedDocumentId: settings.morningRitual.commitmentDocumentId,
                documents: lifeOs.state.knowledge.map(item => ({
                  id: item.id,
                  title: item.title,
                  content: item.content,
                  tags: item.tags,
                })),
              })
            const next = patchRitualProgress(ritualProgress, {
              commitment: {
                confirmedAt: new Date().toISOString(),
                text: resolved.text,
                fingerprint: commitmentFingerprint(resolved.text),
                ...(resolved.documentId ? { documentId: resolved.documentId } : {}),
              },
            })
            settleMorningStep(next, 'commitment', 'done')
          }}
          onEditCommitment={text => {
            setSettings(current => ({
              ...current,
              morningRitual: { ...current.morningRitual, commitmentText: text.slice(0, 800) },
            }))
          }}
          onConfirmWeight={(kg, mode) => {
            const measurements = loadBodyMeasurements()
            const todayWeight = selectTodayWeight({ date: today, entry, measurements })
            if (mode === 'import' && todayWeight && Math.abs(todayWeight.value - kg) < 0.05) {
              if (Math.abs(entry.weightKg - kg) > 0.05) {
                updateEntry({ weightKg: kg, weightMeasuredAt: todayWeight.measuredAt }, 'morning_gate')
              }
              return true
            }
            const measuredAt = new Date().toISOString()
            const saved = saveBodyMeasurements(upsertManualDayWeight(measurements, today, kg, measuredAt))
            if (!saved) {
              showToast('Gewicht konnte nicht gespeichert werden.')
              return false
            }
            setBodyMeasurementTick(value => value + 1)
            updateEntry({ weightKg: kg, weightMeasuredAt: measuredAt }, 'morning_gate', {
              toastMessage: `Gewicht gespeichert: ${kg} kg`,
            })
            appendDailyEvent(createRitualStepEvent({
              date: today,
              stepId: 'weight',
              status: 'updated',
              details: { weightKg: kg },
            }))
            return true
          }}
          onCompleteWeight={() => settleMorningStep(ritualProgress, 'weight', 'done')}
          onSetColdSeconds={seconds => {
            const duration = Math.min(600, Math.max(30, Math.round(seconds)))
            setSettings(current => ({
              ...current,
              morningRitual: { ...current.morningRitual, coldSeconds: duration },
            }))
            setRitualProgress(patchRitualProgress(ritualProgress, { coldTimer: createTimerState(duration) }))
          }}
          onColdTimer={timer => {
            setRitualProgress(patchRitualProgress(ritualProgress, { coldTimer: timer }))
          }}
          onConfirmColdShower={() => {
            updateEntry({ coldShower: true }, 'morning_gate')
            settleMorningStep(ritualProgress, 'coldShower', 'done', { coldShowerDone: true })
          }}
          onConfirmWinner={() => {
            updateEntry({ winnerModeDone: true }, 'morning_gate')
            settleMorningStep(ritualProgress, 'winnerPose', 'done', { winnerModeDone: true })
          }}
          onPickEnergy={energy => {
            updateEntry({ energyLevel: energy }, 'morning_gate')
            settleMorningStep(ritualProgress, 'energy', 'done', { energySet: true })
          }}
          onCompleteTimer={() => {
            settleMorningStep(ritualProgress, 'prayer', 'done')
            if (!gatePreview) navigateTo('today')
          }}
          onSetPushups={value => {
            setRitualProgress(current => {
              const next = { ...current, pushups: value }
              saveMorningRitualProgress(next)
              return next
            })
          }}
          onSetKo={value => {
            setRitualProgress(current => {
              const next = { ...current, ko: value }
              saveMorningRitualProgress(next)
              return next
            })
          }}
          onToggleSelfcare={id => {
            setRitualProgress(current => {
              const checked = current.selfcareChecked.includes(id)
                ? current.selfcareChecked.filter(item => item !== id)
                : [...current.selfcareChecked, id]
              const next = { ...current, selfcareChecked: checked }
              saveMorningRitualProgress(next)
              return next
            })
          }}
          onCompleteStep={step => {
            if (step === 'workout') updateEntry({ pushupsDone: true }, 'morning_gate')
            if (step === 'letsGo') showToast('LETS GO — ready.')
            settleMorningStep(ritualProgress, step, 'done', step === 'workout' ? { pushupsDone: true } : undefined)
          }}
          onSkipStep={step => settleMorningStep(ritualProgress, step, 'skipped')}
          onBack={() => {
            if (gatePreview) {
              setPreviewIndex(value => Math.max(0, value - 1))
              return
            }
            const index = ritualStep ? ritualSteps.indexOf(ritualStep) : -1
            if (index > 0) setReviewStep(ritualSteps[index - 1])
          }}
          canBack={(gatePreview ? previewIndex : (ritualStep ? ritualSteps.indexOf(ritualStep) : 0)) > 0}
          onExit={() => {
            setGatePreview(false)
            setGateBypass(true)
            setGateFinale(false)
            setReviewStep(null)
          }}
          onOpenSettings={() => setSettingsOpen(true)}
          onClosePreview={gatePreview ? () => { setGatePreview(false); setGateBypass(true) } : undefined}
          onStartDay={() => {
            setGateFinale(false)
            setGatePreview(false)
            setGateBypass(true)
            setReviewStep(null)
            navigateTo('today')
          }}
          onSkipToday={() => {
            saveMorningGateSkip(today)
            setGateSkipped(true)
            setGateFinale(false)
            setGatePreview(false)
            setReviewStep(null)
            showToast('Morgen-Ritual für heute ausgesetzt.')
          }}
          onReopenStep={id => {
            setRitualProgress(reopenRitualStep(ritualProgress, id))
            setReviewStep(id)
            setGateFinale(false)
            setGateBypass(false)
          }}
        />
      )}
    </>
  )
}
