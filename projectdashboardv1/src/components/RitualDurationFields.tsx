import type { MorningRitualConfig, MorningRitualStepId } from '../lib/morningGate'
import { clampNumber } from '../lib/appDates'


export function RitualDurationFields({
  id,
  config,
  onChange,
}: {
  id: MorningRitualStepId
  config: MorningRitualConfig
  onChange: (config: MorningRitualConfig) => void
}) {
  const setMinutes = (key: 'coldSeconds' | 'winnerSeconds' | 'prayerSeconds' | 'hotShowerSeconds', value: number, min: number, max: number) => {
    onChange({ ...config, [key]: clampNumber(Math.round(value * 60), min, max) })
  }
  const plannedTime = (
    <label className="ritual-duration">
      <span>Planzeit Min.</span>
      <input
        type="number"
        min={1}
        max={120}
        value={config.stepMinutes[id]}
        onChange={event => onChange({
          ...config,
          stepMinutes: {
            ...config.stepMinutes,
            [id]: clampNumber(Number(event.target.value) || 1, 1, 120),
          },
        })}
      />
    </label>
  )

  switch (id) {
    case 'coldShower':
      return (
        <label className="ritual-duration">
          <span>Minuten</span>
          <input
            type="number"
            min={1}
            max={10}
            value={Math.round(config.coldSeconds / 60)}
            onChange={event => setMinutes('coldSeconds', Number(event.target.value) || 3, 30, 600)}
          />
        </label>
      )
    case 'winnerPose':
      return (
        <label className="ritual-duration">
          <span>Minuten</span>
          <input
            type="number"
            min={1}
            max={10}
            value={Math.round(config.winnerSeconds / 60)}
            onChange={event => setMinutes('winnerSeconds', Number(event.target.value) || 3, 30, 600)}
          />
        </label>
      )
    case 'prayer':
      return (
        <label className="ritual-duration">
          <span>Minuten</span>
          <input
            type="number"
            min={1}
            max={20}
            value={Math.round(config.prayerSeconds / 60)}
            onChange={event => setMinutes('prayerSeconds', Number(event.target.value) || 7, 60, 1200)}
          />
        </label>
      )
    case 'workout':
      return (
        <div className="ritual-duration-row">
          {plannedTime}
          <label className="ritual-duration">
            <span>Pushups</span>
            <input
              type="number"
              min={5}
              max={200}
              value={config.pushupTarget}
              onChange={event => onChange({
                ...config,
                pushupTarget: clampNumber(Number(event.target.value) || 50, 5, 200),
              })}
            />
          </label>
          <label className="ritual-duration">
            <span>KO</span>
            <input
              type="number"
              min={1}
              max={100}
              value={config.koTarget}
              onChange={event => onChange({
                ...config,
                koTarget: clampNumber(Number(event.target.value) || 10, 1, 100),
              })}
            />
          </label>
        </div>
      )
    case 'postShower':
      return (
        <div className="ritual-duration-row">
          <label className="ritual-duration">
            <span>Heiß Min</span>
            <input
              type="number"
              min={1}
              max={10}
              value={Math.round(config.hotShowerSeconds / 60)}
              onChange={event => setMinutes('hotShowerSeconds', Number(event.target.value) || 3, 30, 600)}
            />
          </label>
          <label className="ritual-duration">
            <span>Kalt Sek</span>
            <input
              type="number"
              min={8}
              max={45}
              value={config.coldRinseSeconds}
              onChange={event => onChange({
                ...config,
                coldRinseSeconds: clampNumber(Number(event.target.value) || 20, 8, 45),
              })}
            />
          </label>
        </div>
      )
    case 'medsShake':
    case 'weight':
    case 'gratitude':
    case 'commitment':
    case 'energy':
    case 'headRecovery':
    case 'todos':
    case 'selfcare':
    case 'letsGo':
      return plannedTime
    default: {
      const _exhaustive: never = id
      return _exhaustive
    }
  }
}
