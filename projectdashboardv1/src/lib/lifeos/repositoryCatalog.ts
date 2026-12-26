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
]
const skills = [
  ['design-check','Design','LifeOS, Web-Apps','UI-Qualitätsprüfung und mobile Layouts','Lizenz nicht separat ausgewiesen'],
  ['creative-engine','Video','Creative Studio','Autorisierte Referenzen analysieren und Transition-Rezepte erstellen','Lizenz nicht separat ausgewiesen'],
  ['typesafe-ai','Agenten','LifeOS, Model Lab','Typisierte KI-Entscheidungen und strukturierte Ausgaben','MIT laut Skill-Datei'],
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
      'Repository-Metadaten geprüft: ' + verifiedAt].join('\n\n'),
    source: 'GitHub', sourceUrl: github + repo, type: 'webpage' as const,
    topics: ['Repository & Skills', category, ...projects.split(', ')],
    tags: [CATALOG_TAG, 'repository', category.toLowerCase(), 'status:' + status.toLowerCase().replaceAll(' ', '-'), 'nutzen:' + rating],
    lifeArea: 'work' as const,
  })),
  ...skills.map(([name, category, projects, purpose, license]) => ({
    id: 'tool-catalog:skill:' + name, title: name, summary: 'Skill · Im Repository vorhanden · ' + purpose,
    content: [purpose, 'Quelle: ' + github + 'aboubasem1/project-life-mobile/blob/main/.agents/skills/' + name + '/SKILL.md', 'Projektbereiche: ' + projects, 'Stand: Skill-Datei vorhanden (kein Live-Nachweis)',
      'Lizenz: ' + license, 'Ressourcen: Nur bei Bedarf im Agenten; keine eigene Infrastruktur', 'Alternativen: normaler Agenten-Workflow',
      'Datei geprüft: ' + verifiedAt].join('\n\n'),
    source: 'LifeOS Skill', sourceUrl: github + 'aboubasem1/project-life-mobile/blob/main/.agents/skills/' + name + '/SKILL.md',
    type: 'webpage' as const, topics: ['Repository & Skills', category, ...projects.split(', ')],
    tags: [CATALOG_TAG, 'skill', category.toLowerCase()], lifeArea: 'work' as const,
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
