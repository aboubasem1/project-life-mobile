import { useEffect, useRef, useState } from 'react'
import {
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  Database,
  Eye,
  EyeOff,
  LayoutGrid,
  Moon,
  RotateCcw,
  Smartphone,
  Sparkles,
  Sun,
  User,
  Utensils,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useModalBehavior } from '../hooks/useModalBehavior'
import { buildActionUrl, SHORTCUT_RECIPES } from '../lib/routing'
import {
  clearSyncCredentials,
  createDevicePairing,
  joinDevicePairing,
  loadSyncCredentials,
  refreshPairCode,
} from '../lib/deviceSync'
import type { DeviceSyncCredentials } from '../lib/deviceSync'
import {
  browserHardReloadClient,
  executeHardReload,
  formatRunningVersion,
  hardReloadErrorText,
  selectRunningScriptName,
  HARD_RELOAD_CONFIRM,
} from '../lib/hardReload'
import {
  morningRitualMeta,
  morningRitualPhase,
  moveRitualStep,
  normalizeMorningRitualConfig,
  normalizeSelfcareItems,
} from '../lib/morningGate'
import type { MorningRitualStepId } from '../lib/morningGate'
import { copyText } from '../lib/share'
import { toggleScheduleDay, WEEKDAY_LABELS } from '../lib/habitSchedule'
import { EVENING_CLOSE_CHECK_IDS, EVENING_CLOSE_CHECK_META } from '../lib/dayClose'
import type { EveningCloseCheckId } from '../lib/dayClose'
import { clampNumber } from '../lib/appDates'
import { ACCENT_OPTIONS, DASHBOARD_PLUS_SECTION_IDS } from '../lib/appSettings'
import type { AppSettings, ThemePreference } from '../lib/appSettings'
import type { DashboardPlusSection } from '../lib/lab/types'
import { DASHBOARD_PLUS_TABS } from '../lib/lab/state'
import { DAILY_HABITS } from '../lib/habitDefs'
import { IconButton } from './ui'
import { RitualDurationFields } from './RitualDurationFields'

function ritualPhaseLabel(id: MorningRitualStepId): string {
  const phase = morningRitualPhase(id)
  switch (phase) {
    case 'gate':
      return 'Start'
    case 'heute':
      return 'Planung'
    case 'track':
      return 'Aktiv'
    default: {
      const _exhaustive: never = phase
      return _exhaustive
    }
  }
}

type SettingsCategory = 'general' | 'nutrition' | 'routine' | 'rituals' | 'dashboard' | 'devices' | 'data'

const SETTINGS_CATEGORIES: {
  id: SettingsCategory
  label: string
  hint: string
  icon: LucideIcon
}[] = [
  { id: 'general', label: 'Allgemein', hint: 'Name und Darstellung', icon: User },
  { id: 'nutrition', label: 'Ernährung', hint: 'Makros und Gewicht', icon: Utensils },
  { id: 'routine', label: 'Routine', hint: 'Habits und Fokus', icon: Sun },
  { id: 'rituals', label: 'Rituale', hint: 'Morgen- und Abend-Gate', icon: Moon },
  { id: 'dashboard', label: 'Dashboard', hint: 'Reiter und Layout', icon: LayoutGrid },
  { id: 'devices', label: 'Geräte', hint: 'Sync und Shortcuts', icon: Smartphone },
  { id: 'data', label: 'Daten', hint: 'Backup und Lab-Daten', icon: Database },
]

export function SettingsModal({
  settings,
  lastBackupAt,
  deviceSync,
  onChange,
  onExport,
  onImport,
  onResetLabor,
  onDeviceSyncChange,
  onSyncNow,
  showToast,
  onClose,
  onPreviewMorningGate,
  onOpenIntegrations,
}: {
  settings: AppSettings
  lastBackupAt: string | null
  deviceSync: DeviceSyncCredentials | null
  onChange: (settings: AppSettings) => void
  onExport: () => void
  onImport: (file: File) => Promise<void>
  onResetLabor: () => void
  onDeviceSyncChange: (creds: DeviceSyncCredentials | null) => void
  onSyncNow: () => void
  showToast: (message: string) => void
  onClose: () => void
  onPreviewMorningGate: () => void
  onOpenIntegrations: () => void
}) {
  useModalBehavior(onClose)
  const importInputRef = useRef<HTMLInputElement | null>(null)
  const settingsBodyRef = useRef<HTMLDivElement | null>(null)
  const layout = settings.dashboardPlusLayout
  const [category, setCategory] = useState<SettingsCategory>('general')
  const [copiedShortcut, setCopiedShortcut] = useState<string | null>(null)
  const [pairCode, setPairCode] = useState<string | null>(null)
  const [pairExpiresAt, setPairExpiresAt] = useState<string | null>(null)
  const [joinCode, setJoinCode] = useState('')
  const [syncBusy, setSyncBusy] = useState(false)
  const [reloadBusy, setReloadBusy] = useState(false)
  const reloadLock = useRef(false)
  const [selfcareDraft, setSelfcareDraft] = useState('')
  const [appVersionLine, setAppVersionLine] = useState(() => formatRunningVersion({
    scriptName: selectRunningScriptName(
      [...document.querySelectorAll('script[src]')].map(node => node.getAttribute('src') ?? ''),
    ),
    serviceWorkerControlled: 'serviceWorker' in navigator && navigator.serviceWorker.controller != null,
  }))
  const ritualConfig = normalizeMorningRitualConfig(settings.morningRitual)

  useEffect(() => {
    settingsBodyRef.current?.scrollTo({ top: 0 })
  }, [category])

  useEffect(() => {
    const readVersion = () => {
      setAppVersionLine(formatRunningVersion({
        scriptName: selectRunningScriptName(
          [...document.querySelectorAll('script[src]')].map(node => node.getAttribute('src') ?? ''),
        ),
        serviceWorkerControlled: 'serviceWorker' in navigator && navigator.serviceWorker.controller != null,
      }))
    }
    readVersion()
    if (!('serviceWorker' in navigator)) return
    navigator.serviceWorker.addEventListener('controllerchange', readVersion)
    return () => navigator.serviceWorker.removeEventListener('controllerchange', readVersion)
  }, [])

  const onHardReload = async () => {
    if (reloadLock.current || reloadBusy) return
    if (!window.confirm(HARD_RELOAD_CONFIRM)) return
    reloadLock.current = true
    setReloadBusy(true)
    try {
      const outcome = await executeHardReload(browserHardReloadClient())
      if (!outcome.ok) {
        showToast(hardReloadErrorText(outcome.failures))
        reloadLock.current = false
        setReloadBusy(false)
      }
    } catch {
      showToast('App konnte nicht neu geladen werden.')
      reloadLock.current = false
      setReloadBusy(false)
    }
  }

  const moveDashboardTab = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= layout.order.length) return
    const nextOrder = [...layout.order]
    const [moved] = nextOrder.splice(index, 1)
    nextOrder.splice(target, 0, moved)
    onChange({ ...settings, dashboardPlusLayout: { ...layout, order: nextOrder } })
  }

  const toggleDashboardTabHidden = (id: DashboardPlusSection) => {
    const isHidden = layout.hidden.includes(id)
    if (!isHidden && layout.hidden.length >= DASHBOARD_PLUS_SECTION_IDS.length - 1) return
    const nextHidden = isHidden ? layout.hidden.filter(hiddenId => hiddenId !== id) : [...layout.hidden, id]
    onChange({ ...settings, dashboardPlusLayout: { ...layout, hidden: nextHidden } })
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={event => event.target === event.currentTarget && onClose()}>
      <div className="modal settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div className="modal-header">
          <div><span className="eyebrow">Life OS</span><h2 id="settings-title">Einstellungen</h2></div>
          <IconButton label="Schließen" onClick={onClose}><X size={18} /></IconButton>
        </div>

        <div className="settings-shell">
          <nav className="settings-nav" role="tablist" aria-label="Einstellungskategorien">
            {SETTINGS_CATEGORIES.map(item => {
              const Icon = item.icon
              const active = category === item.id
              return (
                <button
                  type="button"
                  key={item.id}
                  id={`settings-cat-${item.id}`}
                  role="tab"
                  className={active ? 'settings-nav-item is-active' : 'settings-nav-item'}
                  aria-selected={active}
                  title={item.hint}
                  onClick={() => setCategory(item.id)}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>
                    <strong>{item.label}</strong>
                    <small>{item.hint}</small>
                  </span>
                </button>
              )
            })}
          </nav>

          <div
            className="settings-body"
            ref={settingsBodyRef}
            role="tabpanel"
            aria-labelledby={`settings-cat-${category}`}
          >
        <div className="settings-section" hidden={category !== 'general'}>
          <h3>App-Version</h3>
          <p className="settings-help">{appVersionLine}</p>
          <div className="settings-actions">
            <button
              type="button"
              className="primary-button"
              disabled={reloadBusy}
              aria-busy={reloadBusy}
              onClick={() => { void onHardReload() }}
            >
              {reloadBusy ? 'Wird neu geladen …' : 'App neu laden'}
            </button>
          </div>
        </div>

        <div className="settings-section" hidden={category !== 'devices'}>
          <h3>Integrationen</h3>
          <p style={{ margin: '-6px 0 12px', fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Connectoren, Webhooks und Outbound-Events. Die Startseite bleibt unverändert.
          </p>
          <button type="button" className="secondary-button" onClick={onOpenIntegrations}>
            Integrationen öffnen
          </button>
        </div>

        <div className="settings-section" hidden={category !== 'routine'}>
          <h3>Tägliche Gewohnheiten</h3>
          <p style={{ margin: '-6px 0 12px', fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Aktive Habits erscheinen in der Routine. Wochentage steuern, an welchen Tagen sie fällig sind (leer = jeden Tag).
          </p>
          <div className="habit-settings-list">
            {DAILY_HABITS.map(h => {
              const active = settings.activeHabits.includes(h.id)
              const schedule = settings.habitSchedules[h.id]
              return (
                <div className="habit-settings-row" key={h.id}>
                  <button
                    type="button"
                    className={active ? 'choice-button is-active' : 'choice-button'}
                    onClick={() => onChange({
                      ...settings,
                      activeHabits: active
                        ? settings.activeHabits.filter(id => id !== h.id)
                        : [...settings.activeHabits, h.id],
                    })}
                    aria-pressed={active}
                  >
                    {h.label}
                  </button>
                  {active && (
                    <div className="weekday-chip-row" role="group" aria-label={`${h.label} Wochentage`}>
                      {WEEKDAY_LABELS.map(day => {
                        const selected = !schedule || schedule.includes(day.value)
                        return (
                          <button
                            type="button"
                            key={day.value}
                            className={selected ? 'weekday-chip is-active' : 'weekday-chip'}
                            onClick={() => onChange({
                              ...settings,
                              habitSchedules: toggleScheduleDay(settings.habitSchedules, h.id, day.value),
                            })}
                            aria-pressed={selected}
                          >
                            {day.short}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        <div className="settings-section" hidden={category !== 'dashboard'}>
          <h3>Dashboard+ Reiter</h3>
          <p style={{ margin: '-6px 0 12px', fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Reihenfolge und Sichtbarkeit der Dashboard+ Bereiche anpassen. Mindestens ein Reiter bleibt sichtbar.
          </p>
          <ul className="reorder-list">
            {layout.order.map((id, index) => {
              const tab = DASHBOARD_PLUS_TABS.find(t => t.id === id)
              if (!tab) return null
              const hidden = layout.hidden.includes(id)
              return (
                <li key={id} className={hidden ? 'reorder-row is-hidden' : 'reorder-row'}>
                  <tab.icon size={16} />
                  <span className="reorder-row__label">{tab.label}</span>
                  <div className="reorder-row__actions">
                    <IconButton
                      label={`${tab.label} nach oben verschieben`}
                      onClick={() => moveDashboardTab(index, -1)}
                      disabled={index === 0}
                    >
                      <ChevronUp size={15} />
                    </IconButton>
                    <IconButton
                      label={`${tab.label} nach unten verschieben`}
                      onClick={() => moveDashboardTab(index, 1)}
                      disabled={index === layout.order.length - 1}
                    >
                      <ChevronDown size={15} />
                    </IconButton>
                    <IconButton
                      label={hidden ? `${tab.label} einblenden` : `${tab.label} ausblenden`}
                      onClick={() => toggleDashboardTabHidden(id)}
                      className={hidden ? '' : 'is-active'}
                    >
                      {hidden ? <EyeOff size={15} /> : <Eye size={15} />}
                    </IconButton>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>

        <div className="settings-section" hidden={category !== 'general'}>
          <h3>Profil</h3>
          <p className="settings-help">Name erscheint in der Begrüßung und im Tagesablauf.</p>
          <label className="text-field">
            <span>Name</span>
            <input value={settings.name} placeholder="Dein Name" onChange={event => onChange({ ...settings, name: event.target.value })} />
          </label>
        </div>

        <div className="settings-section" hidden={category !== 'general'}>
          <h3>Darstellung</h3>
          <div className="theme-segment" role="group" aria-label="Farbschema">
            {(['light', 'dark', 'system'] as ThemePreference[]).map(theme => (
              <button
                type="button"
                key={theme}
                className={settings.theme === theme ? 'is-active' : ''}
                onClick={() => onChange({ ...settings, theme })}
                aria-pressed={settings.theme === theme}
              >
                {theme === 'light' ? <Sun size={16} /> : theme === 'dark' ? <Moon size={16} /> : <Sparkles size={16} />}
                {theme === 'light' ? 'Hell' : theme === 'dark' ? 'Dunkel' : 'System'}
              </button>
            ))}
          </div>
          <p className="settings-help" style={{ marginTop: 14 }}>Akzentfarbe</p>
          <div className="accent-swatch-row" role="group" aria-label="Akzentfarbe">
            {ACCENT_OPTIONS.map(option => (
              <button
                type="button"
                key={option.id}
                className={settings.accent === option.id ? 'accent-swatch is-active' : 'accent-swatch'}
                style={{ ['--swatch' as string]: option.swatch }}
                onClick={() => onChange({ ...settings, accent: option.id })}
                aria-pressed={settings.accent === option.id}
                aria-label={`Akzentfarbe ${option.label}`}
                title={option.label}
              >
                {settings.accent === option.id && <Check size={14} />}
              </button>
            ))}
          </div>
        </div>

        <div className="settings-section" hidden={category !== 'routine'}>
          <h3>Zeitkapazität pro Tag</h3>
          <p className="settings-help">Verfügbare Minuten für Aufgaben nach Abzug von Arbeit, festen Terminen und Grundbedürfnissen. LifeOS reserviert zusätzlich 20 % Puffer.</p>
          <label className="text-field"><span>Verfügbare Minuten</span><input type="number" min={0} max={1440} step={15} value={settings.dailyCapacityMinutes ?? 360} onChange={event => onChange({ ...settings, dailyCapacityMinutes: clampNumber(Number(event.target.value), 0, 1440) })} /></label>
          <h3>Standard-Fokus</h3>
          <p className="settings-help">
            Fallback für neue Anker und wenn keine eigene Dauer gesetzt ist. Pro Aufgabe kannst du die Dauer beim Bearbeiten überschreiben.
          </p>
          <div className="duration-grid settings-focus-duration">
            {[10, 25, 45].map(minutes => (
              <button
                type="button"
                key={minutes}
                className={settings.focusMinutes === minutes ? 'duration-button is-active' : 'duration-button'}
                onClick={() => onChange({ ...settings, focusMinutes: minutes })}
                aria-pressed={settings.focusMinutes === minutes}
              >
                <strong>{minutes}</strong>
                <span>Min.</span>
              </button>
            ))}
          </div>
          <label className="text-field" style={{ marginTop: 12 }}>
            <span>Eigene Minuten</span>
            <input
              type="number"
              min={5}
              max={120}
              step={5}
              value={settings.focusMinutes}
              onChange={event => onChange({
                ...settings,
                focusMinutes: clampNumber(Number(event.target.value) || 25, 5, 120),
              })}
            />
          </label>
        </div>

        <div className="settings-section" hidden={category !== 'nutrition'}>
          <h3>Makros</h3>
          <p className="settings-help">Tagesziele für Protein, Kalorien und Kohlenhydrate.</p>
          <div className="settings-grid">
            <label className="text-field"><span>Proteinziel in g</span><input type="number" min="50" max="400" step="5" value={settings.proteinGoal} onChange={event => onChange({ ...settings, proteinGoal: clampNumber(Number(event.target.value) || 150, 50, 400) })} /></label>
            <label className="text-field"><span>Kalorienziel</span><input type="number" min="1000" max="8000" step="50" value={settings.calorieGoal} onChange={event => onChange({ ...settings, calorieGoal: clampNumber(Number(event.target.value) || 3500, 1000, 8000) })} /></label>
            <label className="text-field"><span>Fettziel in g</span><input type="number" min="20" max="200" step="5" value={settings.fatGoal} onChange={event => onChange({ ...settings, fatGoal: clampNumber(Number(event.target.value) || 70, 20, 200) })} /></label>
            <label className="text-field"><span>KH-Ziel in g</span><input type="number" min="50" max="500" step="5" value={settings.carbsGoal} onChange={event => onChange({ ...settings, carbsGoal: clampNumber(Number(event.target.value) || 250, 50, 500) })} /></label>
            <label className="text-field"><span>Ballaststoffe in g</span><input type="number" min="10" max="80" step="1" value={settings.fiberGoal} onChange={event => onChange({ ...settings, fiberGoal: clampNumber(Number(event.target.value) || 30, 10, 80) })} /></label>
          </div>
        </div>

        <div className="settings-section" hidden={category !== 'nutrition'}>
          <h3>Körper</h3>
          <p className="settings-help">Größe für den BMI, Start- und Zielgewicht für Lab.</p>
          <div className="settings-grid">
            <label className="text-field"><span>Körpergröße in cm</span><input type="number" min="0" max="250" step="1" value={settings.heightCm || ''} placeholder="für BMI" onChange={event => onChange({ ...settings, heightCm: clampNumber(Number(event.target.value) || 0, 0, 250) })} /></label>
            <label className="text-field"><span>Gewichtsziel in kg</span><input type="number" min="0" max="300" step="0.1" value={settings.weightGoalKg || ''} placeholder="z. B. 70" onChange={event => onChange({ ...settings, weightGoalKg: clampNumber(Number(event.target.value) || 0, 0, 300) })} /></label>
            <label className="text-field"><span>Startgewicht in kg</span><input type="number" min="0" max="300" step="0.1" value={settings.weightStartKg || ''} placeholder="leer = erster Wert" onChange={event => onChange({ ...settings, weightStartKg: clampNumber(Number(event.target.value) || 0, 0, 300) })} /></label>
          </div>
        </div>

        <div className="settings-section" hidden={category !== 'rituals'}>
          <h3>Abend-Gate</h3>
          <p className="settings-help">
            Ab dieser Uhrzeit erscheint der Tagesabschluss. Punkte steuern, was noch zählt.
          </p>
          <div className="settings-actions">
            <button
              type="button"
              className={settings.eveningGate.enabled ? 'choice-button is-active' : 'choice-button'}
              aria-pressed={settings.eveningGate.enabled}
              onClick={() => onChange({
                ...settings,
                eveningGate: { ...settings.eveningGate, enabled: !settings.eveningGate.enabled },
              })}
            >
              {settings.eveningGate.enabled ? 'Gate an' : 'Gate aus'}
            </button>
          </div>
          {settings.eveningGate.enabled && (
            <>
              <label className="select-field" style={{ marginTop: 14 }}>
                <span>Ab Uhrzeit</span>
                <select
                  value={settings.eveningGate.fromHour}
                  onChange={event => onChange({
                    ...settings,
                    eveningGate: {
                      ...settings.eveningGate,
                      fromHour: clampNumber(Number(event.target.value) || 17, 15, 22),
                    },
                  })}
                >
                  {[15, 16, 17, 18, 19, 20, 21, 22].map(hour => (
                    <option key={hour} value={hour}>
                      {`${String(hour).padStart(2, '0')}:00`}
                    </option>
                  ))}
                </select>
              </label>
              <p className="settings-help" style={{ marginTop: 14 }}>Abschluss-Punkte</p>
              <div className="choice-grid">
                {EVENING_CLOSE_CHECK_IDS.map(id => {
                  const meta = EVENING_CLOSE_CHECK_META[id]
                  const active = !settings.eveningGate.hiddenChecks.includes(id)
                  return (
                    <button
                      type="button"
                      key={id}
                      className={active ? 'choice-button is-active' : 'choice-button'}
                      aria-pressed={active}
                      onClick={() => {
                        const hiddenChecks = active
                          ? [...settings.eveningGate.hiddenChecks, id]
                          : settings.eveningGate.hiddenChecks.filter(check => check !== id)
                        const nextHidden = hiddenChecks.length >= EVENING_CLOSE_CHECK_IDS.length
                          ? settings.eveningGate.hiddenChecks.filter(check => check !== id)
                          : hiddenChecks
                        onChange({
                          ...settings,
                          eveningGate: { ...settings.eveningGate, hiddenChecks: nextHidden as EveningCloseCheckId[] },
                        })
                      }}
                    >
                      {meta.label}
                    </button>
                  )
                })}
              </div>
            </>
          )}
        </div>

        <div className="settings-section" hidden={category !== 'rituals'}>
          <h3>Morgen-Ritual</h3>
          <p className="settings-help">
            Reihenfolge, Regeln und Zeiten steuerst du unten. Jeder Timer wird weiterhin manuell gestartet.
          </p>
          <div className="settings-actions">
            <button
              type="button"
              className={settings.morningGateEnabled ? 'choice-button is-active' : 'choice-button'}
              aria-pressed={settings.morningGateEnabled}
              onClick={() => onChange({ ...settings, morningGateEnabled: !settings.morningGateEnabled })}
            >
              {settings.morningGateEnabled ? 'Ritual an' : 'Ritual aus'}
            </button>
            {settings.morningGateEnabled && (
              <button type="button" className="secondary-button" onClick={onPreviewMorningGate}>
                Ablauf jetzt öffnen
              </button>
            )}
          </div>
          {settings.morningGateEnabled && (
            <div className="settings-grid" style={{ marginTop: 14 }}>
              <label className="text-field">
                <span>Shake Protein g</span>
                <input
                  type="number"
                  min={0}
                  max={80}
                  value={ritualConfig.shakeMeal.proteinGrams}
                  onChange={event => onChange({
                    ...settings,
                    morningRitual: {
                      ...ritualConfig,
                      shakeMeal: {
                        ...ritualConfig.shakeMeal,
                        proteinGrams: clampNumber(Number(event.target.value) || 0, 0, 80),
                      },
                    },
                  })}
                />
              </label>
              <label className="text-field">
                <span>Shake kcal</span>
                <input
                  type="number"
                  min={0}
                  max={800}
                  value={ritualConfig.shakeMeal.calories}
                  onChange={event => onChange({
                    ...settings,
                    morningRitual: {
                      ...ritualConfig,
                      shakeMeal: {
                        ...ritualConfig.shakeMeal,
                        calories: clampNumber(Number(event.target.value) || 0, 0, 800),
                      },
                    },
                  })}
                />
              </label>
              <label className="text-field">
                <span>Shake Fett g</span>
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={ritualConfig.shakeMeal.fatGrams}
                  onChange={event => onChange({
                    ...settings,
                    morningRitual: {
                      ...ritualConfig,
                      shakeMeal: {
                        ...ritualConfig.shakeMeal,
                        fatGrams: clampNumber(Number(event.target.value) || 0, 0, 40),
                      },
                    },
                  })}
                />
              </label>
              <label className="text-field">
                <span>Shake KH g</span>
                <input
                  type="number"
                  min={0}
                  max={80}
                  value={ritualConfig.shakeMeal.carbsGrams}
                  onChange={event => onChange({
                    ...settings,
                    morningRitual: {
                      ...ritualConfig,
                      shakeMeal: {
                        ...ritualConfig.shakeMeal,
                        carbsGrams: clampNumber(Number(event.target.value) || 0, 0, 80),
                      },
                    },
                  })}
                />
              </label>
            </div>
          )}
          {settings.morningGateEnabled && (
            <div className="ritual-card-overview">
              <p className="settings-help">
                Alle Karten in Ablauf-Reihenfolge. Regeln erscheinen direkt auf der jeweiligen Karte.
                Timer-Zeiten steuern den echten Timer; Planzeiten sind Richtwerte.
              </p>
              <ol className="ritual-card-grid">
                {ritualConfig.stepOrder.map((id, index) => {
                  const hidden = ritualConfig.hiddenSteps.includes(id)
                  const meta = morningRitualMeta(id, ritualConfig)
                  return (
                    <li key={id} className={hidden ? 'ritual-config-card is-hidden' : 'ritual-config-card'}>
                      <div className="ritual-config-card__head">
                        <div className="ritual-config-card__number" aria-hidden="true">
                          {String(index + 1).padStart(2, '0')}
                        </div>
                        <div className="ritual-config-card__title">
                          <span>{ritualPhaseLabel(id)}</span>
                          <strong>{meta.label}</strong>
                          <small>{hidden ? 'Wird übersprungen' : meta.hint}</small>
                        </div>
                        <div className="ritual-config-card__actions">
                          <IconButton
                            label={`${meta.label} nach oben`}
                            disabled={index === 0}
                            onClick={() => onChange({
                              ...settings,
                              morningRitual: {
                                ...ritualConfig,
                                stepOrder: moveRitualStep(ritualConfig.stepOrder, index, -1),
                              },
                            })}
                          >
                            <ChevronUp size={15} />
                          </IconButton>
                          <IconButton
                            label={`${meta.label} nach unten`}
                            disabled={index === ritualConfig.stepOrder.length - 1}
                            onClick={() => onChange({
                              ...settings,
                              morningRitual: {
                                ...ritualConfig,
                                stepOrder: moveRitualStep(ritualConfig.stepOrder, index, 1),
                              },
                            })}
                          >
                            <ChevronDown size={15} />
                          </IconButton>
                          <IconButton
                            label={hidden ? `${meta.label} einblenden` : `${meta.label} ausblenden`}
                            className={hidden ? '' : 'is-active'}
                            onClick={() => {
                              const hiddenSteps = hidden
                                ? ritualConfig.hiddenSteps.filter(step => step !== id)
                                : [...ritualConfig.hiddenSteps, id]
                              onChange({
                                ...settings,
                                morningRitual: { ...ritualConfig, hiddenSteps },
                              })
                            }}
                          >
                            {hidden ? <EyeOff size={15} /> : <Eye size={15} />}
                          </IconButton>
                        </div>
                      </div>

                      <div className="ritual-config-card__body">
                        <label className="text-field ritual-rule-field">
                          <span>Eigene Regel</span>
                          <textarea
                            rows={3}
                            maxLength={240}
                            value={ritualConfig.stepRules[id]}
                            onChange={event => onChange({
                              ...settings,
                              morningRitual: {
                                ...ritualConfig,
                                stepRules: {
                                  ...ritualConfig.stepRules,
                                  [id]: event.target.value.slice(0, 240),
                                },
                              },
                            })}
                          />
                        </label>
                        <RitualDurationFields
                          id={id}
                          config={ritualConfig}
                          onChange={morningRitual => onChange({ ...settings, morningRitual })}
                        />

                        {id === 'commitment' && (
                          <label className="text-field ritual-card-wide-field">
                            <span>Persönlicher Satz</span>
                            <textarea
                              rows={4}
                              maxLength={800}
                              value={ritualConfig.commitmentText}
                              onChange={event => onChange({
                                ...settings,
                                morningRitual: {
                                  ...ritualConfig,
                                  commitmentText: event.target.value.slice(0, 800),
                                },
                              })}
                            />
                          </label>
                        )}
                        {id === 'commitment' && (
                          <label className="text-field ritual-card-wide-field">
                            <span>Dokument-ID, falls mehrere Vereinbarungen existieren</span>
                            <input
                              value={ritualConfig.commitmentDocumentId}
                              onChange={event => onChange({
                                ...settings,
                                morningRitual: {
                                  ...ritualConfig,
                                  commitmentDocumentId: event.target.value.slice(0, 80),
                                },
                              })}
                            />
                          </label>
                        )}
                        {id === 'gratitude' && (
                          <label className="text-field ritual-card-wide-field">
                            <span>Text zum lauten Vorlesen</span>
                            <textarea
                              rows={5}
                              maxLength={1200}
                              value={ritualConfig.gratitudeText}
                              onChange={event => onChange({
                                ...settings,
                                morningRitual: {
                                  ...ritualConfig,
                                  gratitudeText: event.target.value.slice(0, 1200),
                                },
                              })}
                            />
                          </label>
                        )}

                        {id === 'selfcare' && (
                          <div className="ritual-card-wide-field">
                            <span className="ritual-config-card__field-label">Checkliste</span>
                            <div className="habit-settings-list">
                              {ritualConfig.selfcareItems.map(item => (
                                <button
                                  type="button"
                                  key={item.id}
                                  className="choice-button is-active"
                                  onClick={() => {
                                    if (ritualConfig.selfcareItems.length <= 1) return
                                    onChange({
                                      ...settings,
                                      morningRitual: {
                                        ...ritualConfig,
                                        selfcareItems: ritualConfig.selfcareItems.filter(entry => entry.id !== item.id),
                                      },
                                    })
                                  }}
                                >
                                  {item.label}
                                </button>
                              ))}
                            </div>
                            <label className="text-field" style={{ marginTop: 8 }}>
                              <span>Selfcare-Punkt hinzufügen</span>
                              <input
                                value={selfcareDraft}
                                placeholder="z. B. Haar stylen"
                                onChange={event => setSelfcareDraft(event.target.value)}
                                onKeyDown={event => {
                                  if (event.key !== 'Enter') return
                                  event.preventDefault()
                                  const label = selfcareDraft.trim()
                                  if (!label) return
                                  onChange({
                                    ...settings,
                                    morningRitual: {
                                      ...ritualConfig,
                                      selfcareItems: normalizeSelfcareItems([
                                        ...ritualConfig.selfcareItems,
                                        { id: `selfcare-${Date.now()}`, label },
                                      ]),
                                    },
                                  })
                                  setSelfcareDraft('')
                                }}
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ol>
            </div>
          )}
        </div>

        <div className="settings-section" hidden={category !== 'devices'}>
          <h3>iPhone · Kurzbefehle</h3>
          <p className="settings-help">
            In Kurzbefehle → „URL öffnen“. Life OS als PWA auf dem Home Screen speichern (Teilen → Zum Home-Bildschirm), dann bleiben Daten stabiler.
            Ray-Ban / Meta AI ohne Sync: URL mit <code>?action=note&amp;text=…</code> öffnen. Mit Sync: Webhook unten.
          </p>
          <div className="shortcut-recipe-list">
            {SHORTCUT_RECIPES.map(recipe => {
              const url = buildActionUrl(recipe.kind, recipe.text ? { text: recipe.text } : undefined)
              return (
                <div key={recipe.kind} className="shortcut-recipe">
                  <div>
                    <strong>{recipe.label}</strong>
                    <span>{recipe.hint}</span>
                    <code>{url.replace(/^https?:\/\/[^/]+/, '')}</code>
                  </div>
                  <button
                    type="button"
                    className="small-button"
                    onClick={async () => {
                      const ok = await copyText(url)
                      if (!ok) return
                      setCopiedShortcut(recipe.kind)
                      window.setTimeout(() => setCopiedShortcut(current => (current === recipe.kind ? null : current)), 1600)
                    }}
                  >
                    {copiedShortcut === recipe.kind ? 'Kopiert' : 'URL kopieren'}
                  </button>
                </div>
              )
            })}
          </div>
          <p className="settings-help">
            Fokus mit Dauer: <code>?action=focus&amp;min=25</code>. Werte ohne UI:
            <code>?action=log&amp;protein=180&amp;water=2.5</code> oder
            <code>?action=log&amp;text=180g%20protein</code>. Aufgabe direkt:
            <code>?action=add-task&amp;title=Creatine%20holen</code>.
            Notiz (Journal + Kurznotiz): <code>?action=note&amp;text=Idee</code>.
          </p>
        </div>

        <div className="settings-section" hidden={category !== 'devices'}>
          <h3>Geräte-Sync</h3>
          <p className="settings-help">
            Einmal koppeln, danach automatisch: Speichern lädt hoch, Öffnen/alle 60s holt Updates.
          </p>
          {deviceSync ? (
            <>
              <p className="settings-help">
                Verbunden seit {new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(deviceSync.pairedAt))}
                {deviceSync.lastSyncedAt
                  ? ` · zuletzt ${new Intl.DateTimeFormat('de-DE', { timeStyle: 'short' }).format(new Date(deviceSync.lastSyncedAt))} Uhr`
                  : ''}
              </p>
              {pairCode && (
                <div className="sync-pair-code" aria-live="polite">
                  <strong>{pairCode}</strong>
                  <span>
                    Code gültig bis{' '}
                    {pairExpiresAt
                      ? new Intl.DateTimeFormat('de-DE', { timeStyle: 'short' }).format(new Date(pairExpiresAt))
                      : '—'}{' '}
                    Uhr
                  </span>
                </div>
              )}
              <div className="settings-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={syncBusy}
                  onClick={async () => {
                    setSyncBusy(true)
                    try {
                      const result = await refreshPairCode()
                      setPairCode(result.pairCode)
                      setPairExpiresAt(result.expiresAt)
                      showToast('Code erzeugt — auf dem anderen Gerät eingeben.')
                    } catch (error) {
                      showToast(error instanceof Error ? error.message : 'Code fehlgeschlagen.')
                    } finally {
                      setSyncBusy(false)
                    }
                  }}
                >
                  Weiteres Gerät koppeln
                </button>
                <button type="button" className="secondary-button" disabled={syncBusy} onClick={onSyncNow}>
                  Jetzt synchronisieren
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={syncBusy}
                  onClick={() => {
                    if (!window.confirm('Sync auf diesem Gerät trennen? Daten bleiben lokal.')) return
                    clearSyncCredentials()
                    setPairCode(null)
                    setPairExpiresAt(null)
                    onDeviceSyncChange(null)
                    showToast('Sync getrennt.')
                  }}
                >
                  Sync trennen
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="settings-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={syncBusy}
                  onClick={async () => {
                    setSyncBusy(true)
                    setPairCode(null)
                    try {
                      const result = await createDevicePairing()
                      setPairCode(result.pairCode)
                      setPairExpiresAt(result.expiresAt)
                      onDeviceSyncChange(loadSyncCredentials())
                      showToast(`Code: ${result.pairCode}`)
                    } catch (error) {
                      showToast(error instanceof Error ? error.message : 'Koppeln fehlgeschlagen.')
                    } finally {
                      setSyncBusy(false)
                    }
                  }}
                >
                  {syncBusy ? 'Code wird erzeugt …' : 'Dieses Gerät als Start koppeln'}
                </button>
              </div>
              {pairCode && (
                <div className="sync-pair-code" aria-live="polite">
                  <strong>{pairCode}</strong>
                  <span>Auf dem anderen Gerät unten eingeben</span>
                </div>
              )}
              {syncBusy && !pairCode && (
                <p className="settings-help">Warte auf Sync-Server …</p>
              )}
              <label className="text-field" style={{ marginTop: 12 }}>
                <span>Code von anderem Gerät</span>
                <input
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  placeholder="6-stelliger Code"
                  value={joinCode}
                  onChange={event => setJoinCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                />
              </label>
              <div className="settings-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={syncBusy || joinCode.length !== 6}
                  onClick={async () => {
                    setSyncBusy(true)
                    try {
                      const creds = await joinDevicePairing(joinCode)
                      setJoinCode('')
                      onDeviceSyncChange(creds)
                      showToast('Gerät gekoppelt — Sync läuft automatisch.')
                    } catch (error) {
                      showToast(error instanceof Error ? error.message : 'Beitritt fehlgeschlagen.')
                    } finally {
                      setSyncBusy(false)
                    }
                  }}
                >
                  Mit Code verbinden
                </button>
              </div>
            </>
          )}
        </div>

        <div className="settings-section" hidden={category !== 'devices'}>
          <h3>Webhook</h3>
          {deviceSync ? (
            <>
              <p className="settings-help">
                Kurzbefehle, Watch, Ray-Ban Meta oder andere Apps können schreiben, ohne die App zu öffnen.
                Token nicht teilen — wer ihn hat, kann Tage überschreiben.
              </p>
              <div className="shortcut-recipe-list">
                <div className="shortcut-recipe">
                  <div>
                    <strong>POST URL</strong>
                    <span>JSON an diesen Endpunkt senden</span>
                    <code>{`${window.location.origin}/api/hooks`}</code>
                  </div>
                  <button
                    type="button"
                    className="small-button"
                    onClick={async () => {
                      const ok = await copyText(`${window.location.origin}/api/hooks`)
                      if (!ok) return
                      setCopiedShortcut('webhook-url')
                      window.setTimeout(() => setCopiedShortcut(current => (current === 'webhook-url' ? null : current)), 1600)
                    }}
                  >
                    {copiedShortcut === 'webhook-url' ? 'Kopiert' : 'URL kopieren'}
                  </button>
                </div>
                <div className="shortcut-recipe">
                  <div>
                    <strong>Beispiel JSON</strong>
                    <span>type: log, quick, task oder note</span>
                    <code>{`{"roomId":"${deviceSync.roomId}","deviceToken":"${deviceSync.deviceToken}","type":"log","proteinGrams":180}`}</code>
                  </div>
                  <button
                    type="button"
                    className="small-button"
                    onClick={async () => {
                      const ok = await copyText(JSON.stringify({
                        roomId: deviceSync.roomId,
                        deviceToken: deviceSync.deviceToken,
                        type: 'log',
                        proteinGrams: 180,
                      }, null, 2))
                      if (!ok) return
                      setCopiedShortcut('webhook-json')
                      window.setTimeout(() => setCopiedShortcut(current => (current === 'webhook-json' ? null : current)), 1600)
                    }}
                  >
                    {copiedShortcut === 'webhook-json' ? 'Kopiert' : 'JSON kopieren'}
                  </button>
                </div>
                <div className="shortcut-recipe">
                  <div>
                    <strong>Brille-Notiz JSON</strong>
                    <span>Kurzbefehl: Text aus WhatsApp/Notizen in text setzen</span>
                    <code>{`{"roomId":"${deviceSync.roomId}","deviceToken":"${deviceSync.deviceToken}","type":"note","text":"DEIN TEXT"}`}</code>
                  </div>
                  <button
                    type="button"
                    className="small-button"
                    onClick={async () => {
                      const ok = await copyText(JSON.stringify({
                        roomId: deviceSync.roomId,
                        deviceToken: deviceSync.deviceToken,
                        type: 'note',
                        text: 'DEIN TEXT',
                      }, null, 2))
                      if (!ok) return
                      setCopiedShortcut('webhook-note')
                      window.setTimeout(() => setCopiedShortcut(current => (current === 'webhook-note' ? null : current)), 1600)
                    }}
                  >
                    {copiedShortcut === 'webhook-note' ? 'Kopiert' : 'JSON kopieren'}
                  </button>
                </div>
              </div>
              <div className="settings-help glasses-hook-help">
                <p>Ray-Ban Meta → Life OS (ohne Native-App):</p>
                <ol>
                  <li>Brille: „Hey Meta, schick mir per WhatsApp: …“ oder in die iPhone-Notizen.</li>
                  <li>Kurzbefehle → Automation: neue WhatsApp-Nachricht von dir selbst, oder Teilen-Sheet aus Notizen.</li>
                  <li>Aktion „URL-Inhalt abrufen“: POST auf die Webhook-URL, JSON-Typ <code>note</code>, Text = Diktat.</li>
                  <li>Life OS holt die Notiz beim nächsten Sync — Journal + Kurznotiz.</li>
                </ol>
              </div>
              <p className="settings-help">
                Quick-Text: <code>{`{"type":"quick","text":"180g protein"}`}</code>
                · Aufgabe: <code>{`{"type":"task","title":"Creatine holen"}`}</code>
                · Energie: <code>{`{"type":"log","energy":"high"}`}</code>
                · Notiz: <code>{`{"type":"note","text":"Idee vom Gehen"}`}</code>
              </p>
              <div className="shortcut-recipe-list" style={{ marginTop: 16 }}>
                <div className="shortcut-recipe">
                  <div>
                    <strong>Apple Health Ingest</strong>
                    <span>Waage in Fitdays oder Bitfit → Apple Health → Health Auto Export an diesen Endpunkt</span>
                    <code>{`${window.location.origin}/api/health/ingest`}</code>
                  </div>
                  <button
                    type="button"
                    className="small-button"
                    onClick={async () => {
                      const ok = await copyText(`${window.location.origin}/api/health/ingest`)
                      if (!ok) return
                      setCopiedShortcut('health-url')
                      window.setTimeout(() => setCopiedShortcut(current => (current === 'health-url' ? null : current)), 1600)
                    }}
                  >
                    {copiedShortcut === 'health-url' ? 'Kopiert' : 'URL kopieren'}
                  </button>
                </div>
                <div className="shortcut-recipe">
                  <div>
                    <strong>Health-Header</strong>
                    <span>In Health Auto Export als eigene HTTP-Header setzen</span>
                    <code>{`Authorization: Bearer ${deviceSync.deviceToken}\nX-Life-Os-Room: ${deviceSync.roomId}`}</code>
                  </div>
                  <button
                    type="button"
                    className="small-button"
                    onClick={async () => {
                      const ok = await copyText(`Authorization: Bearer ${deviceSync.deviceToken}\nX-Life-Os-Room: ${deviceSync.roomId}`)
                      if (!ok) return
                      setCopiedShortcut('health-headers')
                      window.setTimeout(() => setCopiedShortcut(current => (current === 'health-headers' ? null : current)), 1600)
                    }}
                  >
                    {copiedShortcut === 'health-headers' ? 'Kopiert' : 'Header kopieren'}
                  </button>
                </div>
              </div>
              <p className="settings-help">
                Health Auto Export kann das native JSON schicken. Einfacher Test:
                <code>{`{"metric":"weight","value":56.8,"unit":"kg","date":"2026-09-13T07:42:00+02:00","source":"Fitdays"}`}</code>
              </p>
            </>
          ) : (
            <p className="settings-help">
              Zuerst Geräte-Sync koppeln. Danach erscheint hier die Webhook-URL mit Token.
            </p>
          )}
        </div>

        <div className="settings-section" hidden={category !== 'data'}>
          <h3>Medis-Erinnerungen</h3>
          <p className="settings-help">
            Nur mit Opt-in. Pro Medikament „Erinnern“ setzen und Uhrzeit eintragen. System-Benachrichtigungen nur, wenn du sie hier erlaubst.
          </p>
          <div className="settings-actions">
            <button
              type="button"
              className={settings.medisRemindersEnabled ? 'choice-button is-active' : 'choice-button'}
              aria-pressed={settings.medisRemindersEnabled}
              onClick={() => onChange({ ...settings, medisRemindersEnabled: !settings.medisRemindersEnabled })}
            >
              {settings.medisRemindersEnabled ? 'Erinnerungen an' : 'Erinnerungen aus'}
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={async () => {
                if (!('Notification' in window)) return
                if (Notification.permission === 'granted') return
                await Notification.requestPermission()
              }}
            >
              <Bell size={16} /> System-Hinweis erlauben
            </button>
          </div>
        </div>

        <div className="settings-section" hidden={category !== 'data'}>
          <h3>Backup</h3>
          <p className="settings-help">
            Vollbackup enthält Tage, Settings, Lab-Daten und XP. Zusätzlich kannst du Geräte-Sync nutzen.
          </p>
          <p className="settings-help">
            Letztes Backup: {lastBackupAt
              ? new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(lastBackupAt))
              : 'noch keines'}
          </p>
          <div className="settings-actions">
            <button type="button" className="secondary-button" onClick={onExport}>
              <ChevronDown size={16} /> Backup exportieren
            </button>
            <button type="button" className="secondary-button" onClick={() => importInputRef.current?.click()}>
              <ChevronUp size={16} /> Backup importieren
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={async event => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) await onImport(file)
              }}
            />
          </div>
        </div>

        <div className="settings-section" hidden={category !== 'data'}>
          <h3>Lab-Daten</h3>
          <p className="settings-help">
            Alte Demo-Daten (Medis, Boards, Finanzen) entfernen und den Datenbereich von Lab neu starten. Tages-Einträge bleiben.
          </p>
          <div className="settings-actions">
            <button type="button" className="secondary-button" onClick={onResetLabor}>
              <RotateCcw size={16} /> Lab-Daten zurücksetzen
            </button>
          </div>
        </div>

        <div className="settings-note" hidden={category !== 'data'}>
          <Bell size={18} />
          <p>Benachrichtigungen werden nie ungefragt angefordert. Timer-Hinweise nur mit bestehender Berechtigung. Mit Geräte-Sync laufen Daten nach dem Koppeln automatisch mit.</p>
        </div>
          </div>
        </div>
        <div className="modal-actions"><button type="button" className="primary-button" onClick={onClose}><Check size={17} /> Fertig</button></div>
      </div>
    </div>
  )
}
