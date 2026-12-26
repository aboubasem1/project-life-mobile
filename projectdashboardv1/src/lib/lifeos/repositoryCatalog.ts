import type { DomainEvent, KnowledgeItem, LifeOsState } from './types'

export const CATALOG_TAG = 'repo-skill-library'
type Status = 'Code vorhanden' | 'Vorgesehen' | 'Evaluiert'
type Row = [name: string, repo: string, category: string, projects: string, rating: number, status: Status, license: string, resources: string, alternatives: string, purpose: string]
const rows: Row[] = [
  ['Impeccable','pbakaus/impeccable','Design','LifeOS, Web-Apps',10,'Vorgesehen','Apache-2.0','Bei Bedarf im Coding-Agent','design-check','UI-Audits, Typografie, responsive Layouts und Designqualität'],
  ['DesignCode','Haruhiyuki/DesignCode','Design','Produktdesign, Print, Branding',9,'Evaluiert','Apache-2.0','Bei Bedarf','Eigene Design-Workflows','Mockups und visuelle Prototypen'],
  ['HyperFrames','heygen-com/hyperframes','Video','Creative Studio',10,'Code vorhanden','Apache-2.0','Browser und FFmpeg; nur als Renderjob','Manueller Schnitt','HTML-basierte Videoproduktion'],
  ['GL Transitions','gl-transitions/gl-transitions','Video','Creative Studio',9,'Code vorhanden','NOASSERTION','WebGL bzw. Renderjob','Eigene Shader','Shaderbasierte Übergänge und Vorschau'],
  ['ComfyUI','Comfy-Org/ComfyUI','Video','Creative Studio',9,'Evaluiert','GPL-3.0','GPU-Worker extern; nicht dauerhaft auf VPS','Manuelle Produktion','Modulare Bild- und Video-Workflows'],
  ['Paperclip','paperclipai/paperclip','Agenten','LifeOS, Operations',10,'Code vorhanden','MIT','Node/Datenbank; vorhandene Instanz nutzen','n8n','Agenten, Aufgaben und Budgets koordinieren'],
  ['OpenCode','anomalyco/opencode','Agenten','LifeOS, Entwicklung',10,'Code vorhanden','MIT','CLI bei Bedarf; Modellkosten separat','Claude Code, Codex','Coding-Agent mit Modellwahl'],
  ['Hermes Agent','NousResearch/hermes-agent','Agenten','Research, Operations',9,'Evaluiert','NOASSERTION','Agenten-Worker; Modellkosten separat','OpenCode','Wiederkehrende Research- und Agentenaufgaben'],
  ['n8n','n8n-io/n8n','Agenten','Operations',10,'Evaluiert','NOASSERTION','Vorhandene Instanz nutzen','Paperclip','Deterministische Prozessautomatisierung'],
  ['Browser Use','browser-use/browser-use','Agenten','Research, Operations',9,'Evaluiert','MIT','Browser-Worker bei Bedarf','Playwright','Browseraufgaben automatisieren'],
  ['Dify','langgenius/dify','Agenten','KI-Anwendungen',6,'Evaluiert','NOASSERTION','Mehrere Dienste; vorerst nicht installieren','n8n, LifeOS','KI-Workflows und Anwendungen'],
  ['Transformers','huggingface/transformers','Agenten','Model Lab',8,'Evaluiert','Apache-2.0','Modellabhängig CPU/GPU; on-demand','Gehostete Modell-API','Spezialisierte KI-Modelle'],
  ['Docling','docling-project/docling','Research','Knowledge Base',10,'Code vorhanden','MIT','CPU-Importjob, ggf. OCR','Markdown/PDF-Import','Dokumente strukturiert aufbereiten'],
  ['Changedetection.io','dgtlmoon/changedetection.io','Research','Opportunity Radar',9,'Evaluiert','Apache-2.0','Geplanter Dienst oder vorhandene Instanz','n8n HTTP-Checks','Webseitenänderungen überwachen'],
  ['Scrapling','D4Vinci/Scrapling','Research','Knowledge Base, Research',9,'Evaluiert','BSD-3-Clause','CPU; optional Browser bei Bedarf','Firecrawl','Web-Daten erfassen'],
  ['Firecrawl','firecrawl/firecrawl','Research','Knowledge Base',8,'Evaluiert','AGPL-3.0','API oder mehrere Dienste; bedarfsweise','Scrapling','Webseiten für Recherche aufbereiten'],
  ['Open Notebook','lfnovo/open-notebook','Research','Knowledge Base',8,'Evaluiert','MIT','App und Datenbank; nicht parallel aufbauen','LifeOS Wissensbibliothek','Quellenbezogene Recherche'],
  ['WhisperX','m-bain/whisperX','Research','Reels, Knowledge Base',9,'Evaluiert','BSD-2-Clause','CPU/GPU-Job; Modelle separat','Vorhandener Whisper-Worker','Transkription und zeitliche Zuordnung'],
  ['InvenTree','inventree/InvenTree','Operations','Produktentwicklung',9,'Code vorhanden','MIT','Vorhandener Import statt neuer Instanz','CSV/Bestandsimport','Bauteile und Bestände verwalten'],
  ['Metabase','metabase/metabase','Operations','Operations, BI',9,'Evaluiert','NOASSERTION','JVM und Datenbank; nur bei Bedarf','Vorhandene Dashboards','KPI-Auswertungen'],
  ['Uptime Kuma','louislam/uptime-kuma','Operations','Infrastruktur',8,'Evaluiert','MIT','Kleiner Monitoring-Dienst; Doppelung vermeiden','LifeOS Monitor','Serviceüberwachung'],
  ['Postiz','gitroomhq/postiz-app','Operations','Content-Produktion',8,'Evaluiert','AGPL-3.0','Mehrere Dienste; bedarfsweise','n8n','Social-Media-Management'],
  ['Twenty','twentyhq/twenty','Operations','CRM',7,'Evaluiert','NOASSERTION','App und Datenbank','Vorhandene CRM-Struktur','Kontaktmanagement'],
  ['ActivityWatch','ActivityWatch/activitywatch','Operations','Produktivität',7,'Evaluiert','MPL-2.0','Desktop-Agent; nicht VPS','LifeOS Aktivität','Lokale Zeiterfassung'],
  ['Typebot','baptisteArno/typebot.io','Operations','Formulare',6,'Evaluiert','NOASSERTION','Builder und Runtime; nur bei Bedarf','Vorhandene Formulare','Interaktive Formulare und Chatbots'],
  ['React Bits','DavidHDev/react-bits','Webdesign','LifeOS, Creative Studio, Produktseiten',10,'Vorgesehen','NOASSERTION','Einzelne Komponenten nach Lizenzprüfung; keine neue Laufzeit','Magic UI, Motion Primitives','Animierte Texte, Interaktionen und Hintergründe'],
  ['GSAP','greensock/GSAP','Webdesign','Creative Studio, Produktseiten',10,'Vorgesehen','NOASSERTION','Clientseitige Timeline bei Bedarf; Lizenzbedingungen prüfen','Motion, CSS','Scroll-Storytelling und koordinierte Animationen'],
  ['Motion','motiondivision/motion','Webdesign','LifeOS, Creative Studio, Produktseiten',10,'Code vorhanden','MIT','Clientseitig; MotionReveal in der Wissensbibliothek','CSS transitions','Layout- und Zustandsanimationen mit Reduced-Motion-Fallback'],
  ['Lenis','darkroomengineering/lenis','Webdesign','Produktseiten',9,'Vorgesehen','MIT','Nur in Marketingseiten; keine globale Scroll-Änderung in LifeOS','Nativer Scroll','Smooth Scrolling und Scroll-Synchronisierung'],
  ['Magic UI','magicuidesign/magicui','Webdesign','LifeOS, Produktseiten',9,'Vorgesehen','MIT','Einzelne Komponenten nach Review','React Bits, Aceternity UI','Animierte Komponenten und Produktinszenierung'],
  ['Paper Shaders','paper-design/shaders','Webdesign','Creative Studio, Produktseiten',9,'Vorgesehen','Apache-2.0','WebGL-Canvas bei Bedarf mit statischem Fallback','CSS gradients','Generative Texturen und Shader'],
  ['React Three Fiber','pmndrs/react-three-fiber','Webdesign','Creative Studio, Produktseiten',9,'Vorgesehen','MIT','Lazy-loaded WebGL; kein VPS-GPU-Dienst','Three.js','Interaktive 3D-Produktansichten'],
  ['Drei','pmndrs/drei','Webdesign','Creative Studio, Produktseiten',9,'Vorgesehen','MIT','Nur mit React Three Fiber','Eigene Three.js-Helfer','Kamera, Modelle und 3D-Hilfsfunktionen'],
  ['Motion Primitives','ibelick/motion-primitives','Webdesign','LifeOS, Produktseiten',9,'Vorgesehen','MIT','Einzelne Komponenten, kein zweites Designsystem','Motion, CSS','Microinteractions und UI-Animationen'],
  ['Theatre.js','theatre-js/theatre','Webdesign','Creative Studio',8,'Evaluiert','Apache-2.0','Editor und Runtime nur im passenden Projekt','GSAP','Visuelle 3D- und Motion-Timelines'],
  ['Rive','rive-app/rive-wasm','Webdesign','Creative Studio, LifeOS',8,'Evaluiert','MIT','WASM und autorisierte Rive-Dateien bei Bedarf','Motion','Interaktive animierte Zustandsmaschinen'],
  ['shadcn/ui','shadcn-ui/ui','Webdesign','LifeOS, Produktseiten',9,'Vorgesehen','MIT','Nur einzelne geprüfte Komponenten; kein Tailwind-Umbau','Vorhandene LifeOS-Komponenten','Anpassbare UI-Bausteine'],
  ['Animata','codse/animata','Webdesign','Creative Studio, Produktseiten',8,'Evaluiert','MIT','Einzelne Tailwind/React-Beispiele prüfen und adaptieren','React Bits','Animationen und Interaktionen'],
  ['Swup','swup/swup','Webdesign','Produktseiten',7,'Evaluiert','MIT','Nur für servergerenderte Websites; nicht im React-Router','Native View Transitions','Seitenübergänge für servergerenderte Seiten'],
]
const skills = [
  ['design-check','Design','LifeOS, Web-Apps','UI-Qualitätsprüfung und mobile Layouts','Lizenz nicht separat ausgewiesen'],
  ['creative-engine','Video','Creative Studio','Autorisierte Referenzen analysieren und Transition-Rezepte erstellen','Lizenz nicht separat ausgewiesen'],
  ['typesafe-ai','Agenten','LifeOS, Model Lab','Typisierte KI-Entscheidungen und strukturierte Ausgaben','MIT laut Skill-Datei'],
  ['web-design-engine','Webdesign','LifeOS, Creative Studio, Produktseiten','Eigener Agenten-Skill für Art Direction, Motion, Komponentenwahl und UI-Qualität','Lokale Originalanleitung'],
] as const
// Upstream links are references, not installed or executed skills.
const externalSkills = [
  ['Taste Skill','Leonxlnx/taste-skill','main/skills/taste-skill/SKILL.md','Art Direction, Referenzen und Browser-Review','MIT'],
  ['Emil Design Engineering','emilkowalski/skills','main/skills/emil-design-eng/SKILL.md','Interaktionen, Timing und Designqualität','MIT'],
  ['Emil Animate','emilkowalski/skills','main/skills/animate/SKILL.md','Animationen gezielt entwerfen','MIT'],
  ['Emil Review Animations','emilkowalski/skills','main/skills/review-animations/SKILL.md','Bestehende Animationen prüfen','MIT'],
  ['Anthropic Frontend Design','anthropics/skills','main/skills/frontend-design/SKILL.md','Eigenständige visuelle Gestaltung und Typografie','Originalbedingungen prüfen'],
  ['GSAP Skills','greensock/gsap-skills','main/skills/gsap-core/SKILL.md','GSAP Core, React, Timelines und ScrollTrigger','MIT'],
  ['Vercel Web Design Guidelines','vercel-labs/agent-skills','main/skills/web-design-guidelines/SKILL.md','UI- und Accessibility-Audits','Originalbedingungen prüfen'],
  ['Vercel React Best Practices','vercel-labs/agent-skills','main/skills/react-best-practices/SKILL.md','React-Performance und Rendering','Originalbedingungen prüfen'],
] as const
const webSources = [
  ['aceternity-ui','Aceternity UI','https://ui.aceternity.com/','Hero-Sektionen und Effekte; Lizenz je Komponente prüfen'],
  ['codrops','Codrops Creative Hub','https://tympanus.net/codrops/hub/','WebGL-, Scroll- und Motion-Tutorials; Lizenz je Beispiel prüfen'],
] as const
const verifiedAt = '26.12.2026'
const github = 'https://github.com/'
export const catalogEntries: Array<Omit<KnowledgeItem, 'createdAt' | 'updatedAt'>> = [
  ...rows.map(([name, repo, category, projects, rating, status, license, resources, alternatives, purpose]) => ({
    id: 'tool-catalog:repo:' + repo.toLowerCase(), title: name,
    summary: `${rating}/10 · ${status} · ${purpose}`,
    content: [purpose, 'Quelle: ' + github + repo, 'Projektbereiche: ' + projects, 'Nutzen (redaktionelle Einschätzung): ' + rating + '/10',
      'Stand: ' + status + ' (kein Live-Nachweis)', 'GitHub-Lizenzsignal: ' + (license === 'NOASSERTION' ? 'Nicht eindeutig; Originalbedingungen prüfen' : license + ' (Originalbedingungen und Drittkomponenten prüfen)'),
      'Ressourcenbedarf (qualitativ): ' + resources, 'Alternativen: ' + alternatives,
      'Repository-Metadaten geprüft: ' + (category === 'Webdesign' ? '27.12.2026' : verifiedAt)].join('\n\n'),
    source: 'GitHub', sourceUrl: github + repo, type: 'webpage' as const,
    topics: ['Repository & Skills', category, ...projects.split(', ')],
    tags: [CATALOG_TAG, 'repository', category.toLowerCase(), 'status:' + status.toLowerCase().replaceAll(' ', '-'), 'nutzen:' + rating],
    lifeArea: 'work' as const,
  })),
  ...skills.map(([name, category, projects, purpose, license]) => ({
    id: 'tool-catalog:skill:' + name, title: name, summary: 'Skill · Im Repository vorhanden · ' + purpose,
    content: [purpose, 'Quelle: ' + github + 'aboubasem1/project-life-mobile/blob/main/.agents/skills/' + name + '/SKILL.md', 'Projektbereiche: ' + projects, 'Stand: Skill-Datei vorhanden (kein Live-Nachweis)',
      'Lizenz: ' + license, 'Ressourcen: Nur bei Bedarf im Agenten; keine eigene Infrastruktur', 'Alternativen: normaler Agenten-Workflow',
      'Datei geprüft: ' + (name === 'web-design-engine' ? '27.12.2026' : verifiedAt)].join('\n\n'),
    source: 'LifeOS Skill', sourceUrl: github + 'aboubasem1/project-life-mobile/blob/main/.agents/skills/' + name + '/SKILL.md',
    type: 'webpage' as const, topics: ['Repository & Skills', category, ...projects.split(', ')],
    tags: [CATALOG_TAG, 'skill', category.toLowerCase()], lifeArea: 'work' as const,
  })),
  ...externalSkills.map(([name, repo, path, purpose, license]) => ({
    id: 'tool-catalog:skill:' + repo.toLowerCase() + ':' + path.split('/').slice(-2,-1)[0], title: name,
    summary: 'Skill · Evaluiert · ' + purpose,
    content: [purpose, 'Quelle: ' + github + repo + '/blob/' + path,
      'Stand: Externe Referenz, nicht installiert. Lokaler Workflow: web-design-engine.',
      'Lizenz: ' + license, 'Ressourcen: Nur bei Bedarf lesen; keine Infrastruktur', 'Geprüft: 27.12.2026'].join('\n\n'),
    source: 'GitHub', sourceUrl: github + repo + '/blob/' + path,
    type: 'webpage' as const, topics: ['Repository & Skills', 'Webdesign', 'LifeOS', 'Creative Studio', 'Produktseiten'],
    tags: [CATALOG_TAG, 'skill', 'webdesign', 'status:evaluiert'], lifeArea: 'work' as const,
  })),
  ...webSources.map(([id, title, sourceUrl, purpose]) => ({
    id: 'tool-catalog:web:' + id, title,
    summary: 'Quelle · Evaluiert · ' + purpose,
    content: [purpose, 'Quelle: ' + sourceUrl, 'Stand: Referenz, nicht installiert', 'Geprüft: 27.12.2026'].join('\n\n'),
    source: 'Webdesign', sourceUrl, type: 'webpage' as const,
    topics: ['Repository & Skills', 'Webdesign', 'Creative Studio', 'Produktseiten'],
    tags: [CATALOG_TAG, 'webdesign', 'status:evaluiert'], lifeArea: 'work' as const,
  })),

]

function canonicalSource(url = ''): string {
  return url.trim().replace(/\.git\/?$/i, '').replace(/\/+$/, '').toLowerCase()
}

export function missingCatalogEntries(state: Pick<LifeOsState, 'knowledge' | 'deleted'>) {
  const ids = new Set(state.knowledge.map(item => item.id))
  const urls = new Set(state.knowledge.map(item => canonicalSource(item.sourceUrl)).filter(Boolean))
  // Honour deletion markers and pre-existing notes with the same repository URL.
  return catalogEntries.filter(item => !ids.has(item.id) && !state.deleted?.['knowledge:' + item.id] && !urls.has(canonicalSource(item.sourceUrl)))
}

export function addCatalogEntries(state: LifeOsState, now: string): { state: LifeOsState; added: number } {
  const items = missingCatalogEntries(state).map(item => ({ ...item, createdAt: now, updatedAt: now }))
  if (!items.length) return { state, added: 0 }
  const events: DomainEvent[] = items.map(item => ({
    id: 'catalog-created:' + item.id, type: 'knowledge.created', entityKind: 'knowledge',
    entityId: item.id, payload: {}, createdAt: now,
  }))
  return { state: { ...state, knowledge: [...items, ...state.knowledge], events: [...state.events, ...events].slice(-2000) }, added: items.length }
}

// Never turn arbitrary synced text into a clickable link.
export function catalogSourceUrl(item: Pick<KnowledgeItem, 'tags' | 'sourceUrl'>): string | undefined {
  if (!item.tags.includes(CATALOG_TAG) || !item.sourceUrl) return
  const allowed = catalogEntries.find(entry => entry.sourceUrl === item.sourceUrl)
  return allowed?.sourceUrl
}
