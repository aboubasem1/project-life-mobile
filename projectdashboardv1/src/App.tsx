import { Printer, Moon, MoreHorizontal, Plus, Search, Settings, Sun, X, Blocks } from 'lucide-react'
import { navigateHash } from './lib/routing'
import { surfacesByPlacement, viewForSurface } from './lib/deviceRole'
import { pushDeviceSync } from './lib/deviceSync'
import { YoLauncher } from './views/lifeos/YoLauncher'
import { EveningGate } from './components/EveningGate'
import { PrivateNotesSheet } from './components/PrivateNotesSheet'
import { greeting, formatLongDate } from './lib/appDates'
import { IconButton } from './components/ui'
import { SURFACE_ICONS } from './app/shared'
import { useApp } from './app/useApp'
import { AppSidebar } from './app/AppSidebar'
import { AppMain } from './app/AppMain'
import { AppDialogs } from './app/AppDialogs'
import { MorningGateLayer } from './app/MorningGateLayer'
import './launch.css'

function App() {
  const app = useApp()
  const {
    setWorkshopOpen, role, view, settings, setSettingsOpen, toast, splashPhase, paletteOpen,
    setPaletteOpen, phoneMoreOpen, setPhoneMoreOpen, captureOpen, captureTab, routineSelectorOpen,
    eveningGateOpen, setEveningGateOpen, privateNotesOpen, setPrivateNotesOpen, privateNotePreset,
    setPrivateNotePreset, privateNoteSavedRef, today, entry, showMorningGate, focusHomeVisible,
    dismissSplash, showToast, updateEntry, resolvedTheme, quickToggleTheme, openSurface,
    openUniversalCapture, commitLifeOsCapture, openPrivateNotes,
  } = app

  const phoneMoreActive = surfacesByPlacement('phone', 'secondary').some(surface => {
    const target = viewForSurface(surface.id)
    return target != null && view === target
  })

  return (
    <div className={view === 'today' ? 'life-app life-app--heute' : 'life-app'}>
      <AppSidebar app={app} />

      <div className="app-stage" inert={showMorningGate || eveningGateOpen || privateNotesOpen || captureOpen || routineSelectorOpen || paletteOpen || undefined}>
        <header className="mobile-header">
          <div className="brand brand--mobile">
            <div className="brand__mark" aria-hidden="true"><span /></div>
            <strong>Life OS</strong>
          </div>
          <div className="mobile-header__actions">
            {!focusHomeVisible && <YoLauncher onOpen={() => openUniversalCapture({ tab: 'ask' })} expanded={captureOpen && captureTab === 'ask'} />}
            <IconButton label="Suchen oder erfassen" onClick={() => setPaletteOpen(true)}>
              <Search size={18} />
            </IconButton>
            <IconButton label="Theme wechseln" onClick={quickToggleTheme}>
              {resolvedTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </IconButton>
            <IconButton label="Einstellungen öffnen" onClick={() => setSettingsOpen(true)}>
              <Settings size={18} />
            </IconButton>
          </div>
        </header>

        <AppMain app={app} />

        <nav className="mobile-nav" aria-label="Mobile Navigation">
          {surfacesByPlacement('phone', 'primary').map(surface => {
            const Icon = SURFACE_ICONS[surface.id]
            const active = viewForSurface(surface.id) === view
            return (
              <button type="button" key={surface.id} className={active ? 'mobile-nav__item is-active' : 'mobile-nav__item'}
                aria-current={active ? 'page' : undefined} onClick={() => openSurface(surface.id)}>
                <Icon size={20} /><span>{surface.label}</span>
              </button>
            )
          })}
          <button
            type="button"
            className={phoneMoreActive ? 'mobile-nav__item is-active' : 'mobile-nav__item'}
            aria-expanded={phoneMoreOpen}
            aria-haspopup="dialog"
            onClick={() => setPhoneMoreOpen(true)}
          >
            <MoreHorizontal size={20} />
            <span>Mehr</span>
          </button>
        </nav>

        {role === 'phone' && phoneMoreOpen && (
          <div className="modal-backdrop" onClick={() => setPhoneMoreOpen(false)}>
            <div
              className="modal modal--small"
              role="dialog"
              aria-modal="true"
              aria-labelledby="phone-more-title"
              onClick={event => event.stopPropagation()}
            >
              <div className="modal-header">
                <div>
                  <h2 id="phone-more-title">Mehr</h2>
                </div>
                <IconButton label="Schließen" onClick={() => setPhoneMoreOpen(false)}>
                  <X size={18} />
                </IconButton>
              </div>
              <div className="phone-more-list">
                <button type="button" className="secondary-button secondary-button--full" onClick={() => {setPhoneMoreOpen(false); navigateHash('studios')}}>
                  <Blocks size={16} />Studios
                </button>
                <button type="button" className="secondary-button secondary-button--full" onClick={() => {setPhoneMoreOpen(false); setWorkshopOpen(true)}}>
                  <Printer size={16} />Werkstatt
                </button>
                {surfacesByPlacement('phone', 'secondary').map(surface => {
                  const Icon = SURFACE_ICONS[surface.id]
                  const target = viewForSurface(surface.id)
                  const open = target != null && view === target
                  return (
                    <button
                      type="button"
                      key={surface.id}
                      className="secondary-button secondary-button--full"
                      aria-current={open ? 'page' : undefined}
                      onClick={() => openSurface(surface.id)}
                    >
                      <Icon size={16} />
                      {surface.label}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {role === 'phone' && view !== 'inbox' && view !== 'knowledge' && view !== 'dashboardPlus' && view !== 'today' && view !== 'checkin' && view !== 'plan' && view !== 'progress' && view !== 'run' && view !== 'studios' && !showMorningGate && (
          <button type="button" className="fab" onClick={() => openUniversalCapture()} aria-label="Schnell hinzufügen">
            <Plus size={22} />
          </button>
        )}
      </div>

      <AppDialogs app={app} />

      <MorningGateLayer app={app} />

      {eveningGateOpen && (
        <EveningGate
          xpMessage={toast?.isXP ? toast.message : undefined}
          initialState={entry.eveningGate}
          date={entry.date}
          inactive={privateNotesOpen}
          onPersist={state => updateEntry({
            eveningGate: state,
            ...(state.done.includes('breathing') ? { breathingDone: true } : {}),
          }, 'evening_gate')}
          onCaptureMemo={text => commitLifeOsCapture({ raw: text, classifyAs: 'note' }, false)}
          onOpenPrivateNotes={openPrivateNotes}
          onFinish={state => {
            updateEntry({
              eveningGate: state,
              breathingDone: true,
              dayClosedAt: state.completedAt ?? new Date().toISOString(),
            }, 'evening_gate', {
              toastMessage: 'Tag abgeschlossen · No Screen.',
            })
            setEveningGateOpen(false)
          }}
          onClose={() => setEveningGateOpen(false)}
        />
      )}

      {privateNotesOpen && (
        <PrivateNotesSheet
          initialText={privateNotePreset}
          onSaved={() => {
            const afterSave = privateNoteSavedRef.current
            privateNoteSavedRef.current = null
            setPrivateNotePreset('')
            afterSave?.()
            void pushDeviceSync().catch(() => undefined)
            showToast('Privater Bereich verschlüsselt aktualisiert.')
          }}
          onClose={() => {
            setPrivateNotesOpen(false)
            setPrivateNotePreset('')
            privateNoteSavedRef.current = null
          }}
        />
      )}

      {splashPhase !== 'done' && (
        <div
          className={splashPhase === 'leaving' ? 'splash-screen is-leaving' : 'splash-screen'}
          role="presentation"
          aria-hidden="true"
          onClick={dismissSplash}
        >
          <div className="splash-screen__orbs">
            <span className="splash-screen__orb splash-screen__orb--one" />
            <span className="splash-screen__orb splash-screen__orb--two" />
            <span className="splash-screen__orb splash-screen__orb--three" />
          </div>
          <div className="splash-screen__content">
            <div className="brand__mark splash-screen__mark"><span /></div>
            <strong className="splash-screen__title">Life OS</strong>
            <p className="splash-screen__greeting">
              {greeting()}{settings.name.trim() ? `, ${settings.name.trim()}` : ''}.
            </p>
            <span className="splash-screen__date">{formatLongDate(today)}</span>
            <div className="splash-screen__loader"><span /></div>
          </div>
        </div>
      )}
    </div>
  )
}

export default App
