import { Bot, BookOpen, CalendarCheck, CalendarDays, ChevronRight, GraduationCap, History, Inbox, Palette, Plug, Printer } from 'lucide-react'
import { lazy, Suspense, useState, type ReactNode } from 'react'
import { dueReviews, type KnowledgeItem, type KnowledgeReview } from '../../lib/lifeos'
import { navigateHash, navigateKnowledgeHash, navigateStudiosSection, type StudiosSection } from '../../lib/routing'
import { AgentControl } from './AgentControl'
import { ActiveRecallPanel } from './ActiveRecallPanel'
import { LifeOsDisclosure, LifeOsEmpty, LifeOsPage } from './lifeosUi'

const MusicCut = lazy(() => import('./MusicCut'))
const CreativeGLPreview = lazy(() => import('./CreativeGLPreview').then(module => ({ default: module.CreativeGLPreview })))

export function StudiosView({ section, items, reviews, onReviewsChange, onAskYo, onOpenWerkstatt, inboxCount }: {
  section: StudiosSection | undefined
  items: KnowledgeItem[]
  reviews: KnowledgeReview[]
  onReviewsChange: (next: KnowledgeReview[]) => void
  onAskYo: () => void
  onOpenWerkstatt: () => void
  inboxCount: number
}) {
  if (section === 'learning') return <LearningStudio items={items} reviews={reviews} onReviewsChange={onReviewsChange} onAskYo={onAskYo} />
  if (section === 'creative') return <CreativeStudio />
  if (section === 'agents') return (
    <LifeOsPage eyebrow="Studios" title="Agenten" action={
      <button type="button" className="small-button" onClick={() => navigateStudios()}>Zur Übersicht</button>
    }>
      <AgentControl />
    </LifeOsPage>
  )
  return <StudiosHome dueCount={dueCount(items, reviews)} inboxCount={inboxCount} onOpenWerkstatt={onOpenWerkstatt} />
}

function navigateStudios() {
  navigateStudiosSection()
}

function dueCount(items: KnowledgeItem[], reviews: KnowledgeReview[]): number {
  const byId = new Map(items.map(item => [item.id, item]))
  return dueReviews(reviews).filter(review => byId.has(review.knowledgeId)).length
}

/** iOS-style overview: one screen, grouped tiles and rows, everything one tap away. */
function StudiosHome({ dueCount, inboxCount, onOpenWerkstatt }: {
  dueCount: number
  inboxCount: number
  onOpenWerkstatt: () => void
}) {
  return (
    <LifeOsPage eyebrow="Übersicht" title="Studios">
      <div className="studios-grid">
        <button type="button" className="studios-tile" onClick={() => navigateHashWithSection('learning')}>
          <GraduationCap size={22} aria-hidden />
          <strong>Lernen</strong>
          <span>Wiederholungen & Lernkarten</span>
          {dueCount > 0 && <em className="studios-tile__badge">{dueCount} fällig</em>}
        </button>
        <button type="button" className="studios-tile" onClick={() => navigateHashWithSection('creative')}>
          <Palette size={22} aria-hidden />
          <strong>Kreativ & Design</strong>
          <span>Reels, Schnitte, Prinzipien</span>
        </button>
        <button type="button" className="studios-tile" onClick={onOpenWerkstatt}>
          <Printer size={22} aria-hidden />
          <strong>Werkstatt</strong>
          <span>CoolPod, Druck, Markt</span>
        </button>
        <button type="button" className="studios-tile" onClick={() => navigateHashWithSection('agents')}>
          <Bot size={22} aria-hidden />
          <strong>Agenten</strong>
          <span>OpenCode-Go & Paperclip</span>
        </button>
      </div>

      <h3 className="studios-section-title">Bereiche</h3>
      <div className="studios-rows">
        <Row icon={<CalendarCheck size={18} aria-hidden />} label="Heute" onClick={() => navigateHash('today')} />
        <Row icon={<BookOpen size={18} aria-hidden />} label="Wissen" onClick={() => navigateHash('knowledge')} />
        <Row icon={<CalendarDays size={18} aria-hidden />} label="Planung" onClick={() => navigateHash('dashboardPlus')} />
        <Row icon={<Inbox size={18} aria-hidden />} label="Eingang" badge={inboxCount > 0 ? inboxCount : undefined}
          onClick={() => navigateHash('inbox')} />
        <Row icon={<History size={18} aria-hidden />} label="Rückblick" onClick={() => navigateHash('progress')} />
        <Row icon={<Plug size={18} aria-hidden />} label="Integrationen" onClick={() => navigateHash('integrations')} />
      </div>
    </LifeOsPage>
  )
}

function navigateHashWithSection(section: StudiosSection) {
  navigateStudiosSection(section)
}

function Row({ icon, label, badge, onClick }: {
  icon: ReactNode
  label: string
  badge?: number
  onClick: () => void
}) {
  return (
    <button type="button" className="studios-row" onClick={onClick}>
      <span className="studios-row__icon">{icon}</span>
      <span className="studios-row__label">{label}</span>
      {badge !== undefined && <em className="studios-row__badge">{badge}</em>}
      <ChevronRight size={16} aria-hidden className="studios-row__chevron" />
    </button>
  )
}

/** Learning Studio: active recall cards, YO learning cards and the knowledge quiz. */
function LearningStudio({ items, reviews, onReviewsChange, onAskYo }: {
  items: KnowledgeItem[]
  reviews: KnowledgeReview[]
  onReviewsChange: (next: KnowledgeReview[]) => void
  onAskYo: () => void
}) {
  const byId = new Map(items.map(item => [item.id, item]))
  const due = dueReviews(reviews).map(review => byId.get(review.knowledgeId)).filter(item => item !== undefined)
  const enabled = reviews.filter(review => review.enabled && byId.has(review.knowledgeId))
  const nextDue = enabled
    .map(review => new Date(review.dueAt).getTime())
    .filter(time => Number.isFinite(time) && time > Date.now())
    .sort((a, b) => a - b)[0]

  return (
    <LifeOsPage eyebrow="Studio" title="Lernen" action={
      <button type="button" className="small-button" onClick={navigateStudios}>Zur Übersicht</button>
    }>
      {due.length ? (
        <>
          <p className="field-hint" role="status">{due.length === 1 ? '1 Karte ist fällig.' : `${due.length} Karten sind fällig.`}</p>
          <section key={due[0].id} className="card workspace-next">
            <h3>{due[0].title}</h3>
            <ActiveRecallPanel item={due[0]} reviews={reviews} onChangeReviews={onReviewsChange} />
          </section>
          {due.length > 1 && <LifeOsDisclosure title={`Weitere Wiederholungen (${due.length - 1})`}>
            {due.slice(1).map(item => <div key={item.id} className="lifeos-list-item"><strong>{item.title}</strong></div>)}
          </LifeOsDisclosure>}
        </>
      ) : (
        <section className="card">
          <LifeOsEmpty title="Nichts fällig" text={nextDue
            ? `Die nächste Wiederholung ist am ${new Date(nextDue).toLocaleDateString('de-DE')}.`
            : 'Aktiviere das Lernen bei einem Wissenseintrag, um kurze Rückfragen zu erhalten.'} />
        </section>
      )}

      <section className="card">
        <h3>YO-Lernkarten</h3>
        <p className="field-hint">Stelle YO eine Frage mit dem Stil „Interaktiv“. Schätze zuerst deine Sicherheit ein und wähle dann eine Antwort. Das Feedback ist lokal. Eine Folgefrage wird erst beim Senden an YO übermittelt.</p>
        <div className="lifeos-actions">
          <button type="button" className="primary-button" onClick={onAskYo}>YO fragen</button>
          <button type="button" className="secondary-button" onClick={() => navigateKnowledgeHash({})}>Wissen-Bibliothek</button>
        </div>
      </section>
    </LifeOsPage>
  )
}

/** Creative & Design Studio: reel analysis, transition recipes and design principles. */
function CreativeStudio() {
  const [musicOpen, setMusicOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  return (
    <LifeOsPage eyebrow="Studio" title="Kreativ & Design" action={
      <button type="button" className="small-button" onClick={navigateStudios}>Zur Übersicht</button>
    }>
      <section className="card">
        <h3>53 Motion · Musikvideo</h3>
        <p className="field-hint">Beat finden, Takes schneiden und Übergänge planen. Beim Schließen wird der Entwurf verworfen.</p>
        <button type="button" className="secondary-button" aria-expanded={musicOpen} onClick={() => setMusicOpen(open => !open)}>{musicOpen ? 'Entwurf schließen' : 'Musikvideo planen'}</button>
        {musicOpen && <Suspense fallback={<p role="status">Editor wird geladen …</p>}><MusicCut /></Suspense>}
      </section>

      <section className="card">
        <h3>Reels & Schnitte</h3>
        <p className="field-hint">Lokale Analyse der importierten Reels: Schnittkandidaten, Beat-Sync und Transition-Rezepte. Hartes und Match-Cut gehen vor Effekten; Kandidaten sind keine bestätigten Effekte.</p>
        <div className="lifeos-actions">
          <button type="button" className="primary-button" onClick={() => navigateKnowledgeHash({ surface: 'processing' })}>
            Reel-Verarbeitung öffnen
          </button>
          <button type="button" className="secondary-button" onClick={() => navigateKnowledgeHash({})}>Zur Bibliothek</button>
        </div>
      </section>

      <section className="card">
        <h3>Übergangs-Vorschau</h3>
        <p className="field-hint">Lokale WebGL-Vorschau für Übergänge, ohne Medienupload und ohne Render.</p>
        <button type="button" className="secondary-button" aria-expanded={previewOpen} onClick={() => setPreviewOpen(current => !current)}>{previewOpen ? 'Vorschau schließen' : 'Vorschau starten'}</button>
        {previewOpen && <Suspense fallback={<p role="status">Vorschau wird geladen…</p>}><CreativeGLPreview /></Suspense>}
      </section>

      <LifeOsDisclosure title="Design-Prinzipien">
        <p className="field-hint">Regeln für neue LifeOS-Screens, geprüft bei 390 px Breite:</p>
        <ul className="studios-principles">
          <li>Ein Schritt, eine Entscheidung.</li>
          <li>Genau eine Hauptaktion hebt sich hervor.</li>
          <li>Das Wichtigste steht zuerst oder zuletzt.</li>
          <li>Wesentliches zuerst, Alles andere auf Wunsch.</li>
          <li>Zeige, was erledigt ist und was offen bleibt.</li>
          <li>Fertig bedeutet: geprüft, inklusive dem, was nicht geprüft wurde.</li>
        </ul>
      </LifeOsDisclosure>
    </LifeOsPage>
  )
}
