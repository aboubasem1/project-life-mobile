import { useEffect, useMemo, useState } from 'react'
import { Search, X } from 'lucide-react'
import { searchLifeOs, type EntityKind, type LifeOsState, type SearchHit } from '../../lib/lifeos'
import type { AppView } from '../../lib/routing'

type Command = {
  id: string
  title: string
  hint: string
  view?: AppView
  action?: 'capture'
}

const COMMANDS: Command[] = [
  { id: 'capture', title: 'Neu erfassen', hint: 'Aufgabe, Notiz oder Idee', action: 'capture' },
  { id: 'inbox', title: 'Eingang öffnen', hint: 'Organisieren', view: 'inbox' },
  { id: 'knowledge', title: 'Wissen', hint: 'Gespeichertes Wissen', view: 'knowledge' },
  { id: 'decisions', title: 'Entscheidungen', hint: 'Entscheidungstagebuch', view: 'decisions' },
  { id: 'reviews', title: 'Reviews', hint: 'Täglich bis jährlich', view: 'reviews' },
  { id: 'signals', title: 'Signale', hint: 'Messen', view: 'signals' },
  { id: 'insights', title: 'Insights', hint: 'Nur belegte Muster', view: 'insights' },
  { id: 'integrations', title: 'Integrationen', hint: 'Agenten, Claude, ChatGPT, Verbindungen', view: 'integrations' },
  { id: 'labor', title: 'Lab / Daten', hint: 'Projekte, Ziele und Bestände', view: 'dashboardPlus' },
  { id: 'run', title: 'Generational Run', hint: 'Heute, Experimente, Review', view: 'run' },
]

export const KIND_LABELS: Record<EntityKind, string> = {
  capture: 'Eingang',
  task: 'Aufgabe',
  project: 'Projekt',
  goal: 'Ziel',
  note: 'Notiz',
  knowledge: 'Wissen',
  decision: 'Entscheidung',
  signal: 'Signal',
  review: 'Review',
  activity: 'Aktivität',
}

export function CommandPalette({
  recentSearches,
  onRememberSearch,
  onClearSearches,
  state,
  projects,
  goals,
  tasks,
  onClose,
  onNavigate,
  onOpenCapture,
  onAskJo,
  onOpenHit,
}: {
  recentSearches: string[]
  onRememberSearch: (query: string) => void
  onClearSearches: () => void
  state: LifeOsState
  projects: Array<{ id: string; label: string; description?: string; outcome?: string; nextAction?: string; tasks: Array<{ id: string; title: string; done: boolean }> }>
  goals: Array<{ id: string; title: string; timeframe: 'Jahr' | 'Quartal' | 'Monat' | 'Woche'; percent: number; dueDate: string; description?: string; outcome?: string; metric?: string }>
  tasks: Array<{ id: string; title: string; project?: string }>
  onClose: () => void
  onNavigate: (view: AppView, entityId?: string) => void
  onOpenCapture: (preset?: string) => void
  onAskJo: (question: string) => void
  onOpenHit: (hit: SearchHit) => void
}) {
  const [query, setQuery] = useState('')

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const hits = useMemo(
    () => searchLifeOs(state, query, { projects, goals, tasks }),
    [state, query, projects, goals, tasks],
  )
  const commands = COMMANDS.filter(item => (
    !query.trim()
    || `${item.title} ${item.hint}`.toLowerCase().includes(query.trim().toLowerCase())
  ))

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={event => event.target === event.currentTarget && onClose()}>
      <div className="modal modal--small lifeos-palette" role="dialog" aria-modal="true" aria-labelledby="palette-title">
        <div className="modal-header">
          <div>
            <h2 id="palette-title">Suche</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Schließen"><X size={18} /></button>
        </div>
        <label className="text-field">
          <span className="sr-only">Suchen oder erfassen</span>
          <div className="lifeos-search-line">
            <Search size={16} />
            <input
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Suchen oder Enter zum Erfassen"
              autoFocus
              onKeyDown={event => {
                if (event.key === 'Enter' && query.trim()) {
                  event.preventDefault()
                  onOpenCapture(query.trim())
                }
              }}
            />
          </div>
        </label>
        {!query.trim() && recentSearches.length > 0 && (
          <section className="lifeos-recent-searches" aria-label="Letzte Suchen">
            <div><strong>Letzte Suchen</strong><button type="button" className="small-button" onClick={onClearSearches}>Löschen</button></div>
            <div>{recentSearches.map(recent => <button key={recent} type="button" className="secondary-button" onClick={() => setQuery(recent)}>{recent}</button>)}</div>
          </section>
        )}
        <div className="lifeos-palette-list">
          <button type="button" className="lifeos-palette-item" onClick={() => onAskJo(query.trim())}>
            <strong>YO fragen</strong>
            <span>{query.trim() ? `„${query.trim()}“` : 'Antwort aus deinem Wissen'}</span>
          </button>
          {commands.map(item => (
            <button
              key={item.id}
              type="button"
              className="lifeos-palette-item"
              onClick={() => {
                if (item.action === 'capture') onOpenCapture()
                else if (item.view) onNavigate(item.view)
              }}
            >
              <strong>{item.title}</strong>
              <span>{item.hint}</span>
            </button>
          ))}
          {hits.map(hit => (
            <button
              key={`${hit.kind}-${hit.id}`}
              type="button"
              className="lifeos-palette-item"
              onClick={() => { if (query.trim()) onRememberSearch(query.trim()); onOpenHit(hit) }}
            >
              <strong>{hit.title}</strong>
              <span>{hit.snippet === KIND_LABELS[hit.kind] ? hit.snippet : `${KIND_LABELS[hit.kind]} · ${hit.snippet}`}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
