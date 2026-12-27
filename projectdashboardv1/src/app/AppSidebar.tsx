import { Printer, Moon, Settings, Sun, Blocks } from 'lucide-react'
import { navigateHash } from '../lib/routing'
import { surfacesByPlacement, viewForSurface } from '../lib/deviceRole'
import { SURFACE_ICONS } from './shared'
import type { AppController } from './useApp'

export function AppSidebar({ app }: { app: AppController }) {
  const {
    setWorkshopOpen, entries, view, setSettingsOpen, lifeOs, paletteOpen, captureOpen,
    routineSelectorOpen, eveningGateOpen, privateNotesOpen, today, score, anchors, completedAnchors,
    showMorningGate, resolvedTheme, quickToggleTheme, openSurface,
  } = app

  return (
    <aside className="sidebar" aria-label="Hauptnavigation" inert={showMorningGate || eveningGateOpen || privateNotesOpen || captureOpen || routineSelectorOpen || paletteOpen || undefined}>
        <div className="brand">
          <div className="brand__mark" aria-hidden="true">
            <span />
          </div>
          <div>
            <strong>Life OS</strong>
            <span>Version 1</span>
          </div>
        </div>

        <nav className="sidebar-nav">
          <span className="nav-group-label">Übersicht</span>
          {surfacesByPlacement('desktop', 'primary').filter(surface => surface.id !== 'settings').map(surface => {
            const Icon = SURFACE_ICONS[surface.id]
            const target = viewForSurface(surface.id)
            const label = surface.id === 'files' && lifeOs.inboxCount > 0
              ? `${surface.label} (${lifeOs.inboxCount})`
              : surface.label
            return (
              <button
                type="button"
                key={surface.id}
                className={target != null && view === target ? 'nav-item is-active' : 'nav-item'}
                aria-current={target != null && view === target ? 'page' : undefined}
                onClick={() => openSurface(surface.id)}
              >
                <Icon size={18} />
                <span>{label}</span>
              </button>
            )
          })}
        </nav>
        <nav className="sidebar-nav" aria-label="Mehr">
          <span className="nav-group-label">Mehr</span>
          {surfacesByPlacement('desktop', 'secondary').filter(surface => surface.id !== 'settings').map(surface => {
            const Icon = SURFACE_ICONS[surface.id]
            const target = viewForSurface(surface.id)
            return (
              <button
                type="button"
                key={surface.id}
                className={target != null && view === target ? 'nav-item is-active' : 'nav-item'}
                aria-current={target != null && view === target ? 'page' : undefined}
                onClick={() => openSurface(surface.id)}
              >
                <Icon size={18} />
                <span>{surface.label}</span>
              </button>
            )
          })}
          <button type="button" className="nav-item" onClick={() => navigateHash('studios')}>
            <Blocks size={18} /><span>Studios</span>
          </button>
          <button type="button" className="nav-item" onClick={() => setWorkshopOpen(true)}>
            <Printer size={18} /><span>Werkstatt</span>
          </button>
        </nav>

        <div className="sidebar-spacer" />

        <div className="sidebar-status">
          <div className="sidebar-status__top">
            <span>Heute</span>
            <strong>{entries.some(item => item.date === today) ? `${score}%` : '—'}</strong>
          </div>
          <div className="mini-progress" aria-hidden="true">
            <span style={{ width: `${score}%` }} />
          </div>
          <p>
            {anchors.length ? `${completedAnchors} von ${anchors.length} Ankern erledigt` : 'Keine Anker geplant'}
          </p>
        </div>

        <div className="sidebar-actions">
          <button type="button" className="nav-item" onClick={quickToggleTheme}>
            {resolvedTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            <span>{resolvedTheme === 'dark' ? 'Heller Modus' : 'Dunkler Modus'}</span>
          </button>
          <button type="button" className="nav-item" onClick={() => setSettingsOpen(true)}>
            <Settings size={18} />
            <span>Einstellungen</span>
          </button>
        </div>
      </aside>
  )
}
