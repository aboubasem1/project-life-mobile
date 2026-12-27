import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { CalendarPlus, Check, Pause, Play, RotateCcw, X } from 'lucide-react'
import { releaseScreenWakeLock, requestScreenWakeLock } from '../lib/wakeLock'
import type { FocusSession } from '../lib/focusSession'
import { useModalBehavior } from '../hooks/useModalBehavior'
import { clampNumber } from '../lib/appDates'
import { IconButton } from './ui'


export function FocusModal({
  session,
  onChangeMinutes,
  onClose,
  onFinish,
  onExportToCalendar,
}: {
  session: FocusSession
  onChangeMinutes: (minutes: number) => void
  onClose: () => void
  onFinish: () => void
  onExportToCalendar: () => void
}) {
  const [secondsLeft, setSecondsLeft] = useState(session.minutes * 60)
  const [running, setRunning] = useState(false)
  const [editingDuration, setEditingDuration] = useState(false)
  const [draftMinutes, setDraftMinutes] = useState(String(session.minutes))
  const finishedRef = useRef(false)
  const wakeLockRef = useRef<Awaited<ReturnType<typeof requestScreenWakeLock>>>(null)
  const durationInputRef = useRef<HTMLInputElement | null>(null)
  useModalBehavior(onClose)

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSecondsLeft(session.minutes * 60)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRunning(false)
    finishedRef.current = false
    setDraftMinutes(String(session.minutes))
    setEditingDuration(false)
  }, [session.minutes])

  useEffect(() => {
    if (!editingDuration) return
    durationInputRef.current?.focus()
    durationInputRef.current?.select()
  }, [editingDuration])

  useEffect(() => {
    let cancelled = false

    const syncWakeLock = async () => {
      if (!running) {
        await releaseScreenWakeLock(wakeLockRef.current)
        wakeLockRef.current = null
        return
      }
      const sentinel = await requestScreenWakeLock()
      if (cancelled) {
        await releaseScreenWakeLock(sentinel)
        return
      }
      wakeLockRef.current = sentinel
    }

    void syncWakeLock()

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && running) void syncWakeLock()
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisibility)
      void releaseScreenWakeLock(wakeLockRef.current)
      wakeLockRef.current = null
    }
  }, [running])

  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => {
      setSecondsLeft(current => {
        if (current <= 1) {
          window.clearInterval(timer)
          setRunning(false)
          if (!finishedRef.current) {
            finishedRef.current = true
            if ('Notification' in window && Notification.permission === 'granted') {
              new Notification('Fokusblock beendet', { body: session.title })
            }
            window.setTimeout(() => onFinish(), 0)
          }
          return 0
        }
        return current - 1
      })
    }, 1000)
    return () => window.clearInterval(timer)
  }, [running, session.title, onFinish])

  const commitDraftMinutes = () => {
    const next = clampNumber(Number(draftMinutes) || session.minutes, 5, 120)
    setEditingDuration(false)
    if (next !== session.minutes) onChangeMinutes(next)
    else setDraftMinutes(String(session.minutes))
  }

  const adjustMinutes = (delta: number) => {
    if (running) return
    setEditingDuration(false)
    onChangeMinutes(clampNumber(session.minutes + delta, 5, 120))
  }

  const startEditing = () => {
    if (running) return
    setDraftMinutes(String(session.minutes))
    setEditingDuration(true)
  }

  const displayMinutes = Math.floor(secondsLeft / 60)
  const displaySeconds = secondsLeft % 60
  const progress = 1 - secondsLeft / (session.minutes * 60)
  const statusLabel = running
    ? 'Bleib bei diesem Schritt'
    : secondsLeft === 0
      ? 'Zeit ist um'
      : editingDuration
        ? 'Minuten eingeben · Enter'
        : 'Tippen oder ± zum Anpassen'

  return (
    <div className="focus-overlay" role="dialog" aria-modal="true" aria-labelledby="focus-title">
      <div className="focus-noise" aria-hidden="true" />
      <div className="focus-topbar">
        <div className="brand brand--focus"><div className="brand__mark"><span /></div><strong>Life OS</strong></div>
        <IconButton label="Fokusmodus schließen" onClick={onClose}><X size={19} /></IconButton>
      </div>
      <div className="focus-content">
        <span className="eyebrow">Nur jetzt</span>
        <h1 id="focus-title">{session.title}</h1>
        <div
          className={running ? 'focus-timer' : 'focus-timer focus-timer--editable'}
          style={{ '--focus-progress': `${progress * 360}deg` } as CSSProperties}
        >
          <div className="focus-timer__inner">
            {!running && (
              <button
                type="button"
                className="focus-timer__step"
                onClick={() => adjustMinutes(-5)}
                aria-label="5 Minuten weniger"
                disabled={session.minutes <= 5}
              >
                −
              </button>
            )}
            <div className="focus-timer__readout">
              {editingDuration ? (
                <form
                  className="focus-timer__edit"
                  onSubmit={event => {
                    event.preventDefault()
                    commitDraftMinutes()
                  }}
                >
                  <input
                    ref={durationInputRef}
                    type="number"
                    min={5}
                    max={120}
                    step={1}
                    inputMode="numeric"
                    aria-label="Fokusdauer in Minuten"
                    value={draftMinutes}
                    onChange={event => setDraftMinutes(event.target.value)}
                    onBlur={commitDraftMinutes}
                    onKeyDown={event => {
                      if (event.key === 'Escape') {
                        setEditingDuration(false)
                        setDraftMinutes(String(session.minutes))
                      }
                    }}
                  />
                  <span className="focus-timer__unit">Min.</span>
                </form>
              ) : (
                <button
                  type="button"
                  className="focus-timer__time"
                  onClick={startEditing}
                  disabled={running}
                  aria-label={running ? 'Verbleibende Zeit' : 'Fokusdauer anpassen'}
                >
                  <strong>{String(displayMinutes).padStart(2, '0')}:{String(displaySeconds).padStart(2, '0')}</strong>
                </button>
              )}
              <span>{statusLabel}</span>
            </div>
            {!running && (
              <button
                type="button"
                className="focus-timer__step"
                onClick={() => adjustMinutes(5)}
                aria-label="5 Minuten mehr"
                disabled={session.minutes >= 120}
              >
                +
              </button>
            )}
          </div>
        </div>
        <div className="focus-duration-row">
          {[10, 15, 25, 45, 60].map(value => (
            <button type="button" key={value} className={session.minutes === value ? 'is-active' : ''} onClick={() => onChangeMinutes(value)} disabled={running}>
              {value} Min.
            </button>
          ))}
        </div>
        <div className="focus-controls">
          <button type="button" className="secondary-button" onClick={() => { setRunning(false); setSecondsLeft(session.minutes * 60) }}>
            <RotateCcw size={17} /> Reset
          </button>
          <button
            type="button"
            className="focus-play"
            onClick={() => {
              setEditingDuration(false)
              setRunning(current => !current)
            }}
          >
            {running ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" />}
          </button>
          <button type="button" className="primary-button" onClick={onFinish}>
            <Check size={17} /> Fertig
          </button>
        </div>
        <button type="button" className="text-button focus-calendar-link" onClick={onExportToCalendar}>
          <CalendarPlus size={15} /> In Kalender legen
        </button>
      </div>
    </div>
  )
}
