import { describe, expect, it } from 'vitest'
import { assessOpportunity, researchKey, researchKnowledgeDraft, researchRevision, type ResearchSource } from './researchIntelligence'

const source: ResearchSource = { kind: 'paper', provider: 'registry-a', externalId: '10.1234/Example', title: 'Example study', url: 'https://example.org/study', observedAt: '2026-12-26T10:00:00Z', evidenceLevel: 'preclinical' }
const factors = { evidence: 5, commercialAccess: 5, differentiation: 5, marketDemand: 5, timing: 5, feasibility: 5 }

describe('research metadata foundation', () => {
  it('deduplicates DOI variants across providers', () => {
    expect(researchKey(source)).toBe(researchKey({ ...source, provider: 'registry-b', externalId: 'https://doi.org/10.1234/example' }))
  })
  it('keeps publication kind codes and jurisdictions distinct', () => {
    const patent = { ...source, kind: 'patent' as const, externalId: 'EP 1234567 A1' }
    expect(researchKey(patent)).toBe('patent:EP1234567A1')
    expect(researchKey({ ...patent, externalId: 'EP1234567B1' })).not.toBe(researchKey(patent))
    expect(researchKey({ ...patent, externalId: 'US1234567A1' })).not.toBe(researchKey(patent))
  })
  it('recognizes NCT identifiers and rejects missing identity', () => {
    expect(researchKey({ kind: 'trial', provider: 'ctg', externalId: 'nct12345678' })).toBe('trial:NCT12345678')
    expect(() => researchKey({ ...source, externalId: '' })).toThrow()
  })
  it('does not make unchanged polling a revision', () => {
    expect(researchRevision(source)).toBe(researchRevision({ ...source, observedAt: '2026-12-27T00:00:00Z' }))
    expect(researchRevision(source)).not.toBe(researchRevision({ ...source, evidenceLevel: 'clinical' }))
  })
  it('only produces private source-only drafts after review; IDs remain stable', () => {
    expect(researchKnowledgeDraft({ source, review: 'new', topics: [] }, source.observedAt)).toBeNull()
    const draft = researchKnowledgeDraft({ source, review: 'approved', topics: ['Oncology'] }, source.observedAt)
    expect(draft).toMatchObject({ privacy: 'private', evidenceStatus: 'source_only', type: 'research', topics: ['Biotech', 'Oncology'] })
    expect(researchKnowledgeDraft({ source, review: 'approved', topics: [] }, '2026-12-27T00:00:00Z')?.id).toBe(draft?.id)
    expect(() => researchKnowledgeDraft({ source: { ...source, url: 'javascript:alert(1)' }, review: 'approved', topics: [] }, source.observedAt)).toThrow()
  })
  it('blocks risk, keeps missing data unknown and limits high scores', () => {
    expect(assessOpportunity(factors)).toEqual({ score: 100, coverage: 100, disposition: 'review' })
    expect(assessOpportunity(factors, true).disposition).toBe('blocked')
    expect(assessOpportunity({ ...factors, commercialAccess: null }).score).toBeNull()
    expect(assessOpportunity({ ...factors, timing: null }).score).toBe(90)
    expect(() => assessOpportunity({ ...factors, evidence: 6 })).toThrow()
  })
})
