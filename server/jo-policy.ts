import { normalizeToken, normalizeTopic, rankKnowledge, type KnowledgeDoc } from '../projectdashboardv1/src/lib/lifeos/knowledgeRank.js'

/**
 * Fixed privacy rules for Jo Chat. They run before Jev and no model can lift them.
 * When unsure, the answer is "private".
 */

// Matched at the start of a normalized word (ä -> ae, ß -> ss).
const PRIVATE_STEMS = [
  'arzt', 'aerzt', 'therap', 'diagnos', 'medikament', 'tablette', 'symptom', 'krank', 'blutwert', 'blutdruck',
  'depress', 'adhs', 'psych', 'gesundheit', 'schwanger', 'sexu', 'allergi', 'schlafprotokoll', 'schlaftagebuch', 'patientenakte',
  'gehalt', 'schulden', 'kredit', 'iban', 'kontostand', 'bankkonto', 'girokonto', 'finanz', 'steuererkl', 'vermoegen',
  'einkommen', 'miete', 'versicherung',
  'freundin', 'ehefrau', 'ehemann', 'ehepartner', 'familie', 'mutter', 'vater', 'eltern', 'schwester', 'bruder', 'beziehung',
  'tagebuch', 'journal', 'passwort', 'passwoert', 'kennwort', 'geheim', 'privat', 'vertraulich', 'zugangsdaten',
]
const PRIVATE_WORDS = new Set(['sex', 'operation', 'steuer', 'steuern', 'kind', 'kinder', 'sohn', 'tochter', 'konto', 'pin', 'schlaf'])
const PRIVATE_PATTERNS = [
  /[^\s@]+@[^\s@]+\.[a-z]{2,}/i,
  /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}/,
  /(?:\+|\b00)\d[\d ()/-]{7,}\d/,
  /\b(?:sk|pk|ghp|xox[a-z])[-_][A-Za-z0-9_-]{12,}/,
]
const PRIVATE_AREAS = new Set(['health', 'relationships'])
const PRIVATE_TOPICS = new Set(['health', 'finance'])

export function isPrivateText(text: string): boolean {
  if (PRIVATE_PATTERNS.some(pattern => pattern.test(text))) return true
  return normalizeToken(text).split(' ').some(word => (
    PRIVATE_WORDS.has(word) || PRIVATE_STEMS.some(stem => word.startsWith(stem))
  ))
}

export function isPrivateDoc(doc: KnowledgeDoc): boolean {
  if (doc.privacy === 'shareable') return false
  if (doc.privacy === 'private') return true
  if (!doc.lifeArea || PRIVATE_AREAS.has(doc.lifeArea)) return true
  if ([...doc.topics, ...doc.tags].some(topic => PRIVATE_TOPICS.has(normalizeTopic(topic)))) return true
  return isPrivateText([doc.title, doc.summary, doc.content, doc.source, ...doc.topics, ...doc.tags].join(' '))
}

const MAX_HITS = 5

/** `hits` may be shown to the owner. Only `shareable` may leave for a free model. */
export function selectContext(docs: KnowledgeDoc[], question: string, previousPrivate: boolean): {
  private: boolean
  /** Private only because the turn before was. The owner may declare a new topic. */
  inherited: boolean
  hits: KnowledgeDoc[]
  shareable: KnowledgeDoc[]
} {
  const byId = new Map(docs.map(doc => [doc.id, doc]))
  const ranked = rankKnowledge(docs, question, docs.length || 1)
  const best = ranked[0]?.score ?? 0
  // Entries that only share a common word would add noise and block harmless questions.
  const relevant = ranked.filter(hit => hit.score >= best / 2).flatMap(hit => {
    const doc = byId.get(hit.id)
    return doc ? [doc] : []
  })
  const hasPrivate = relevant.some(isPrivateDoc)
  const hits = relevant.slice(0, MAX_HITS)
  const shareable = hits.filter(doc => !isPrivateDoc(doc))
  const own = isPrivateText(question) || hasPrivate
  const inherited = !own && previousPrivate && shareable.length === 0
  return { private: own || inherited, inherited, hits, shareable }
}

export function chooseRoute(input: { private: boolean; freeReady: boolean; lookup: boolean; hits: number }): 'sources' | 'free' {
  if (input.private || !input.freeReady) return 'sources'
  if (input.lookup && input.hits > 0) return 'sources'
  return 'free'
}
