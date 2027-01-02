// Scientific audit MVP (Issue #119, P1): pure, deterministic validation and
// German markdown rendering for evidence-quality audits of public studies.
// No network, no storage of its own: results are meant to be saved as an
// existing research KnowledgeItem (types.ts), reusing its evidenceStatus values.

export type AuditSourceKind = 'doi' | 'pmid' | 'url' | 'unknown'

export type AuditSource = {
  kind: AuditSourceKind
  /** Canonical locator (DOI/PubMed/URL) or null when explicitly unknown. */
  canonical: string | null
  /** ISO date (YYYY-MM-DD) of retrieval, empty string when unknown. */
  retrievedAt: string
}

export type AuditQualityDimension =
  | 'study_design'
  | 'bias_confounding'
  | 'reporting'
  | 'replication'
  | 'applicability'

export type AuditQualityRating = 'adequate' | 'limited' | 'poor' | 'unknown'

export type AuditIntegrityKind =
  | 'retraction'
  | 'correction'
  | 'citation_mismatch'
  | 'suspicious_numbers'
  | 'suspicious_images'
  | 'missing_raw_data'
  | 'disclosed_simulation'

export type AuditIntegrityFlag = {
  kind: AuditIntegrityKind
  detail: string
  /** Optional locator (page, section, figure) backing this flag. */
  sourceLocator?: string
}

export type AuditFindingType =
  | 'confirmed'
  | 'partially_confirmed'
  | 'not_confirmed'
  | 'contradicted'
  | 'conflicting'
  | 'unknown'

/** Matches KnowledgeItem.evidenceStatus so audits save into research cards unchanged. */
export type AuditVerification = 'verified' | 'mixed' | 'unverified' | 'source_only'

export type ScientificAuditRecord = {
  id: string
  createdAt: string
  updatedAt: string
  claim: string
  source: AuditSource
  /** Locator of the exact claim inside the source (page, section, table). */
  claimLocator?: string
  /** Study design as free text, empty string when unknown. */
  studyDesign: string
  quality: Partial<Record<AuditQualityDimension, { rating: AuditQualityRating; note?: string }>>
  integrity: AuditIntegrityFlag[]
  finding: { type: AuditFindingType; summary: string }
  verification: AuditVerification
  limitations: string[]
  missingData: string[]
}

export const auditQualityDimensions: readonly AuditQualityDimension[] = [
  'study_design', 'bias_confounding', 'reporting', 'replication', 'applicability',
]

export const auditQualityLabels: Record<AuditQualityDimension, string> = {
  study_design: 'Studiendesign',
  bias_confounding: 'Verzerrung und Störgrößen',
  reporting: 'Berichterstattung',
  replication: 'Replikation',
  applicability: 'Übertragbarkeit',
}

const auditRatingLabels: Record<AuditQualityRating, string> = {
  adequate: 'angemessen',
  limited: 'eingeschränkt',
  poor: 'mangelhaft',
  unknown: 'unbekannt',
}

export const auditIntegrityLabels: Record<AuditIntegrityKind, string> = {
  retraction: 'Retraktion',
  correction: 'Korrektur',
  citation_mismatch: 'Zitat weicht von Quelle ab',
  suspicious_numbers: 'Auffällige Zahlenmuster',
  suspicious_images: 'Auffällige Bilder',
  missing_raw_data: 'Rohdaten fehlen',
  disclosed_simulation: 'Simulation offengelegt',
}

export const auditFindingLabels: Record<AuditFindingType, string> = {
  confirmed: 'Bestätigt',
  partially_confirmed: 'Teilweise bestätigt',
  not_confirmed: 'Nicht bestätigt',
  contradicted: 'Widerlegt',
  conflicting: 'Widersprüchliche Befunde',
  unknown: 'Unbekannt',
}

const auditVerificationLabels: Record<AuditVerification, string> = {
  verified: 'Geprüft',
  mixed: 'Gemischt',
  unverified: 'Ungeprüft',
  source_only: 'Nur Quelle',
}

const isoDate = /^\d{4}-\d{2}-\d{2}$/
const trackingParameters = /^(utm_|fbclid$|gclid$)/i

/** Canonicalizes a DOI, PMID or URL. Anything else stays explicitly unknown. */
export function normalizeAuditSource(input: string): AuditSource {
  const text = input.trim()
  const doi = text.match(/(?:doi[:\s]*|doi\.org\/)(10\.\d{4,9}\/\S+?)[.,;)\]]*$/i)
    ?? text.match(/\b(10\.\d{4,9}\/\S+?)[.,;)\]]*$/i)
  if (doi) return { kind: 'doi', canonical: 'https://doi.org/' + doi[1].toLowerCase(), retrievedAt: '' }
  // PMIDs have no leading zeros and are only recognized with an explicit prefix.
  const pmid = text.match(/^(?:pmid[:\s]*|https?:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/)([1-9]\d{0,8})\/?$/i)
  if (pmid) return { kind: 'pmid', canonical: 'https://pubmed.ncbi.nlm.nih.gov/' + Number(pmid[1]) + '/', retrievedAt: '' }
  if (/^https?:\/\//i.test(text)) {
    try {
      const url = new URL(text)
      if (url.username || url.password) return { kind: 'unknown', canonical: null, retrievedAt: '' }
      for (const key of [...url.searchParams.keys()]) {
        if (trackingParameters.test(key)) url.searchParams.delete(key)
      }
      const canonical = url.toString().replace(/\?$/, '')
      return { kind: 'url', canonical, retrievedAt: '' }
    } catch { /* falls through to unknown */ }
  }
  return { kind: 'unknown', canonical: null, retrievedAt: '' }
}

/** Creates a record where every unset field is explicitly unknown, never guessed. */
export function createScientificAudit(input: {
  id: string
  now: string
  claim: string
  sourceInput?: string
  source?: AuditSource
  claimLocator?: string
  studyDesign?: string
}): ScientificAuditRecord {
  return {
    id: input.id,
    createdAt: input.now,
    updatedAt: input.now,
    claim: input.claim.trim(),
    source: input.source ?? normalizeAuditSource(input.sourceInput ?? ''),
    claimLocator: input.claimLocator?.trim() || undefined,
    studyDesign: input.studyDesign?.trim() ?? '',
    quality: {},
    integrity: [],
    finding: { type: 'unknown', summary: '' },
    verification: 'unverified',
    limitations: [],
    missingData: [],
  }
}

/** Deterministic validation. Empty array means valid; messages are German and user-facing. */
export function validateScientificAudit(record: ScientificAuditRecord): string[] {
  const errors: string[] = []
  if (!record.id.trim()) errors.push('ID fehlt.')
  if (!record.claim.trim()) errors.push('Behauptung fehlt.')
  if (record.source.kind !== 'unknown' && !record.source.canonical?.trim()) {
    errors.push('Quelle ohne kanonische Kennung.')
  }
  if (record.source.retrievedAt && !isoDate.test(record.source.retrievedAt)) {
    errors.push('Abrufdatum muss ein Datum im Format JJJJ-MM-TT sein.')
  }
  if (record.verification === 'verified' && !record.source.canonical) {
    errors.push('Geprüfte Zitate brauchen eine kanonische Quelle (DOI, PMID oder URL).')
  }
  for (const [dimension, entry] of Object.entries(record.quality) as [AuditQualityDimension, { rating: AuditQualityRating; note?: string }][]) {
    if (!auditQualityDimensions.includes(dimension)) {
      errors.push('Unbekannte Qualitätsdimension: ' + dimension + '.')
      continue
    }
    if (!(entry.rating in auditRatingLabels)) {
      errors.push('Unbekannte Bewertung für Dimension ' + dimension + '.')
    }
  }
  for (const flag of record.integrity) {
    if (!(flag.kind in auditIntegrityLabels)) {
      errors.push('Unbekannter Integritätshinweis: ' + flag.kind + '. Automatische Flags erzeugen keine Betrugsetiketten.')
      continue
    }
    if (!flag.detail.trim()) errors.push('Integritätshinweis ' + flag.kind + ' ohne Beschreibung.')
  }
  if (!(record.finding.type in auditFindingLabels)) {
    errors.push('Unbekannter Befundtyp.')
  }
  for (const text of [...record.limitations, ...record.missingData]) {
    if (!text.trim()) errors.push('Leere Einträge sind nicht erlaubt.')
  }
  return errors
}

/** Renders a validated audit as German markdown for a research knowledge card. */
export function scientificAuditToMarkdown(record: ScientificAuditRecord): string {
  const lines: string[] = ['# Wissenschaftliche Prüfung', '']
  lines.push('## Quelle', '')
  if (record.source.canonical) {
    lines.push('- Kennung: ' + record.source.canonical)
    lines.push('- Typ: ' + { doi: 'DOI', pmid: 'PMID', url: 'URL' }[record.source.kind as 'doi' | 'pmid' | 'url'])
  } else {
    lines.push('- Kennung: Unbekannt')
  }
  lines.push('- Abrufdatum: ' + (record.source.retrievedAt || 'Unbekannt'))
  if (record.claimLocator) lines.push('- Fundstelle: ' + record.claimLocator)
  lines.push('', '## Behauptung', '', record.claim, '')
  lines.push('## Studiendesign', '', record.studyDesign || 'Unbekannt', '')
  lines.push('## Qualitätsbewertung', '')
  lines.push('| Dimension | Bewertung | Anmerkung |', '|---|---|---|')
  for (const dimension of auditQualityDimensions) {
    const entry = record.quality[dimension]
    lines.push('| ' + auditQualityLabels[dimension] + ' | ' +
      auditRatingLabels[entry?.rating ?? 'unknown'] + ' | ' + (entry?.note ?? '') + ' |')
  }
  lines.push('', '## Integritätshinweise', '')
  if (record.integrity.length) {
    for (const flag of record.integrity) {
      const locator = flag.sourceLocator ? ' (Fundstelle: ' + flag.sourceLocator + ')' : ''
      lines.push('- ' + auditIntegrityLabels[flag.kind] + ': ' + flag.detail.trim() + locator)
    }
  } else {
    lines.push('- Keine erfasst. Eine fehlende Prüfung bleibt unbekannt.')
  }
  lines.push('', '## Befund', '',
    'Typ: ' + auditFindingLabels[record.finding.type],
    'Zusammenfassung: ' + (record.finding.summary.trim() || 'Unbekannt'), '')
  lines.push('## Verifikationsstatus', '', auditVerificationLabels[record.verification], '')
  lines.push('## Einschränkungen', '')
  for (const text of record.limitations) lines.push('- ' + text)
  if (!record.limitations.length) lines.push('- Unbekannt.')
  lines.push('', '## Fehlende Daten', '')
  for (const text of record.missingData) lines.push('- ' + text)
  if (!record.missingData.length) lines.push('- Unbekannt.')
  lines.push('', '> Automatische Hinweise sind keine Betrugsvorwürfe und kein Evidenznachweis.',
    '> Freigabe nur nach menschlicher Prüfung.')
  return lines.join('\n')
}
