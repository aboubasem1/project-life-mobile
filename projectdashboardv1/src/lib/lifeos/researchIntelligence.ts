import type { KnowledgeItem } from './types.js'

/** Metadata only; a source is not an independently verified claim. */
export type ResearchKind = 'paper' | 'patent' | 'trial' | 'organization' | 'funding' | 'licensing'
export type ReviewState = 'new' | 'unclear' | 'due' | 'approved' | 'archived'
export type EvidenceLevel = 'unknown' | 'preprint' | 'preclinical' | 'clinical' | 'regulatory' | 'commercial'
export type ResearchSource = {
  kind: ResearchKind
  provider: string
  externalId: string
  title: string
  url: string
  observedAt: string
  publishedAt?: string
  evidenceLevel: EvidenceLevel
  summary?: string
  familyId?: string
  jurisdiction?: string
  legalStatus?: string
  legalStatusAsOf?: string
}
export type ResearchCandidate = {
  source: ResearchSource
  review: ReviewState
  topics: string[]
  /** Analyst-authored, not treated as verified evidence. */
  reviewNote?: string
}

const doiPattern = /^10\.\d{4,9}\/\S+$/i
const trialPattern = /^NCT\d{8}$/
const patentPattern = /^[A-Z]{2}\d{4,}[A-Z]\d?$/

/** Provider-independent identities for canonical identifiers; never dedup patents by title. */
export function researchKey(source: Pick<ResearchSource, 'kind' | 'provider' | 'externalId'>): string {
  const id = source.externalId.trim()
  if (!id) throw new Error('Missing external identifier')
  const doi = id.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '').toLowerCase()
  if (source.kind === 'paper' && doiPattern.test(doi)) return `doi:${doi}`
  if (source.kind === 'trial' && trialPattern.test(id.toUpperCase())) return `trial:${id.toUpperCase()}`
  const patent = id.toUpperCase().replace(/[\s.-]/g, '')
  if (source.kind === 'patent' && patentPattern.test(patent)) return `patent:${patent}`
  const provider = source.provider.trim().toLowerCase()
  if (!provider) throw new Error('Missing source provider')
  return `${source.kind}:${encodeURIComponent(provider)}:${encodeURIComponent(id)}`
}

/** Detect meaningful revisions without using observation time alone. */
export function researchRevision(source: ResearchSource): string {
  return JSON.stringify([researchKey(source), source.title.trim(), source.publishedAt ?? null,
    source.evidenceLevel, source.summary ?? null, source.familyId ?? null,
    source.jurisdiction ?? null, source.legalStatus ?? null, source.legalStatusAsOf ?? null])
}

/** Review-approved only; the caller must check for the stable ID and never overwrite manual edits. */
export function researchKnowledgeDraft(candidate: ResearchCandidate, reviewedAt: string): KnowledgeItem | null {
  if (candidate.review !== 'approved') return null
  const { source } = candidate
  const url = new URL(source.url)
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Invalid source URL')
  if (!source.title.trim() || !Number.isFinite(Date.parse(reviewedAt))) throw new Error('Invalid review')
  const key = researchKey(source)
  return {
    id: `research:${encodeURIComponent(key)}`,
    title: source.title.trim().slice(0, 160),
    summary: (source.summary ?? '').slice(0, 500),
    content: [
      `Quellennachweis: ${source.url}`,
      `Externe ID: ${source.externalId}`,
      `Erfasst: ${source.observedAt}`,
      `Evidenzstufe: ${source.evidenceLevel} (keine eigenständige Faktenprüfung)`,
      source.familyId ? `Patentfamilie: ${source.familyId}` : '',
      source.legalStatus ? `Rechtsstandsangabe: ${source.legalStatus} (${source.jurisdiction ?? 'unbekannt'}, Stand ${source.legalStatusAsOf ?? 'unbekannt'})` : '',
      candidate.reviewNote ? `Review: ${candidate.reviewNote}` : '',
    ].filter(Boolean).join('\n'),
    source: source.provider,
    sourceUrl: url.href,
    type: 'research',
    topics: [...new Set(['Biotech', ...candidate.topics.map(topic => topic.trim()).filter(Boolean)])].slice(0, 20),
    tags: ['research:biotech', `research:${source.kind}`],
    evidenceStatus: 'source_only',
    privacy: 'private',
    lifeArea: 'work',
    createdAt: reviewedAt,
    updatedAt: reviewedAt,
  }
}

export type OpportunityFactors = {
  evidence: number | null
  commercialAccess: number | null
  differentiation: number | null
  marketDemand: number | null
  timing: number | null
  feasibility: number | null
}
const weights: Record<keyof OpportunityFactors, number> = {
  evidence: 25, commercialAccess: 20, differentiation: 15, marketDemand: 15, timing: 10, feasibility: 15,
}
export type OpportunityAssessment = {
  score: number | null
  coverage: number
  disposition: 'insufficient_data' | 'watch' | 'review' | 'blocked'
}
/** Triage priority, never investment advice or a probability of success. All factors use 0–5. */
export function assessOpportunity(factors: OpportunityFactors, unresolvedCriticalRisk = false): OpportunityAssessment {
  let covered = 0
  let total = 0
  for (const key of Object.keys(weights) as Array<keyof OpportunityFactors>) {
    const value = factors[key]
    if (value === null) continue
    if (!Number.isFinite(value) || value < 0 || value > 5) throw new Error(`Invalid factor: ${key}`)
    covered += weights[key]
    total += weights[key] * value / 5
  }
  const sufficient = covered >= 80 && factors.evidence !== null && factors.commercialAccess !== null
  const score = sufficient ? Math.round(total) : null // Unknowns never increase priority.
  return {
    score,
    coverage: covered,
    disposition: unresolvedCriticalRisk ? 'blocked' : score === null ? 'insufficient_data' : score >= 65 ? 'review' : 'watch',
  }
}
