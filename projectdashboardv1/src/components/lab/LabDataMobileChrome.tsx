import { ChevronLeft, ChevronRight, Plus, Search, SlidersHorizontal, X } from 'lucide-react'
import {
  LAB_DATA_GROUPS,
  contextLineForSection,
  labDataAreaById,
  type LabDataQuickAction,
  type LabDataSection,
} from '../../lib/labDataNav'

/** Phone header. The overview offers search, an area offers the way back and its one add action. */
export function LabDataMobileChrome({
  section,
  contextLine,
  onBack,
  onSearchToggle,
  searchOpen,
  onOpenSettings,
  onQuickAction,
}: {
  section: LabDataSection
  contextLine: string
  onBack: () => void
  onSearchToggle: () => void
  searchOpen: boolean
  onOpenSettings: () => void
  onQuickAction: (action: LabDataQuickAction) => void
}) {
  const area = labDataAreaById(section)
  const overview = section === 'overview'
  const action = area.quickAction
  return (
    <header className="lab-head">
      {!overview && (
        <button type="button" className="icon-button" aria-label="Zurück zum Lab" onClick={onBack}><ChevronLeft size={20} /></button>
      )}
      <div>
        <h1>{overview ? 'Lab' : area.label}</h1>
        {!overview && <p>{contextLine}</p>}
      </div>
      {overview && <>
        <button type="button" className="icon-button" aria-label="Bereiche anpassen" onClick={onOpenSettings}><SlidersHorizontal size={18} /></button>
        <button type="button" className="icon-button" aria-label={searchOpen ? 'Suche schließen' : 'Suchen'} aria-pressed={searchOpen} onClick={onSearchToggle}>
          {searchOpen ? <X size={18} /> : <Search size={18} />}
        </button>
      </>}
      {!overview && action && (
        <button type="button" className="primary-button" onClick={() => onQuickAction(action.id)}><Plus size={16} aria-hidden="true" /> {action.label}</button>
      )}
    </header>
  )
}

/** All areas with their open numbers. One tap opens an area. */
export function LabAreaList({ visible, counts, onOpen }: {
  visible: readonly LabDataSection[]
  counts: Partial<Record<LabDataSection, string | number>>
  onOpen: (section: LabDataSection) => void
}) {
  return (
    <div className="lab-areas">
      {LAB_DATA_GROUPS.map(group => {
        const areas = group.sectionIds.filter(id => id !== 'overview' && visible.includes(id)).map(labDataAreaById)
        return areas.length > 0 && (
          <section key={group.id} aria-labelledby={`lab-areas-${group.id}`}>
            <h2 id={`lab-areas-${group.id}`}>{group.label}</h2>
            <ul>
              {areas.map(({ id, label, icon: Icon }) => (
                <li key={id}>
                  <button type="button" onClick={() => onOpen(id)}>
                    <span aria-hidden="true"><Icon size={19} /></span>
                    <strong>{label}</strong>
                    <small>{contextLineForSection(id, counts)}</small>
                    <ChevronRight size={17} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
