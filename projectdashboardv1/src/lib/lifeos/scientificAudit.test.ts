import { test, expect } from 'vitest'
import {
  createScientificAudit, normalizeAuditSource, scientificAuditToMarkdown, validateScientificAudit,
  type AuditIntegrityFlag, type ScientificAuditRecord,
} from './scientificAudit'

const NOW = '2027-01-02'

function record(overrides: Partial<ScientificAuditRecord> = {}): ScientificAuditRecord {
  return {
    ...createScientificAudit({ id: 'audit-1', now: NOW, claim: 'Studie X zeigt Effekt Y.', sourceInput: 'doi:10.1000/XYZ.2026' }),
    ...overrides,
  }
}

test('normalizes DOI, PMID and URLs deterministically', () => {
  expect(normalizeAuditSource('  DOI: 10.1000/XYZ.2026.')).toEqual({
    kind: 'doi', canonical: 'https://doi.org/10.1000/xyz.2026', retrievedAt: '',
  })
  expect(normalizeAuditSource('https://doi.org/10.1234/ABC-DEF').canonical).toBe('https://doi.org/10.1234/abc-def')
  expect(normalizeAuditSource('PMID 32165498')).toEqual({
    kind: 'pmid', canonical: 'https://pubmed.ncbi.nlm.nih.gov/32165498/', retrievedAt: '',
  })
  expect(normalizeAuditSource('pubmed.ncbi.nlm.nih.gov/007').kind).toBe('unknown')
  expect(normalizeAuditSource('https://Example.com/Studie/?utm_source=x&fbclid=y&q=effekt')).toEqual({
    kind: 'url', canonical: 'https://example.com/Studie/?q=effekt', retrievedAt: '',
  })
  expect(normalizeAuditSource('Handschriftliche Notiz ohne Kennung')).toEqual({
    kind: 'unknown', canonical: null, retrievedAt: '',
  })
})

test('unknown is explicit instead of guessed', () => {
  const unknown = record({ source: normalizeAuditSource('') })
  expect(unknown.source).toEqual({ kind: 'unknown', canonical: null, retrievedAt: '' })
  expect(validateScientificAudit(unknown)).toEqual([])
  const markdown = scientificAuditToMarkdown(unknown)
  expect(markoutUnknownCount(markdown)).toBeGreaterThanOrEqual(4)
})

function markoutUnknownCount(markdown: string): number {
  return markdown.split('Unbekannt').length - 1
}

test('verified citation needs a canonical source, unverified does not', () => {
  expect(validateScientificAudit(record({ verification: 'verified', source: { kind: 'doi', canonical: 'https://doi.org/10.1000/x', retrievedAt: NOW } }))).toEqual([])
  const unverified = record({ source: normalizeAuditSource('Blogpost ohne DOI') })
  expect(validateScientificAudit(unverified)).toEqual([])
  const falseVerified = record({ verification: 'verified', source: normalizeAuditSource('Blogpost ohne DOI') })
  expect(validateScientificAudit(falseVerified)).toEqual(['Geprüfte Zitate brauchen eine kanonische Quelle (DOI, PMID oder URL).'])
})

test('corrections and retractions are recorded without becoming misconduct labels', () => {
  const corrected: AuditIntegrityFlag[] = [
    { kind: 'correction', detail: 'Korrektur vom 12.11.2026 betrifft Abbildung 3.', sourceLocator: 'Correction Notice' },
  ]
  const retracted = record({ integrity: [{ kind: 'retraction', detail: 'Retraktion über PubMed sichtbar.' }] })
  expect(validateScientificAudit(retracted)).toEqual([])
  expect(scientificAuditToMarkdown(record({ integrity: corrected })))
    .toContain('- Korrektur: Korrektur vom 12.11.2026 betrifft Abbildung 3. (Fundstelle: Correction Notice)')
})

test('suspicious numbers stay an observation, not an accusation', () => {
  const flagged = record({
    integrity: [{ kind: 'suspicious_numbers', detail: 'Standardabweichung passt nicht zu Stichprobengröße in Tabelle 2.' }],
  })
  expect(validateScientificAudit(flagged)).toEqual([])
  const markdown = scientificAuditToMarkdown(flagged)
  expect(markdown).toContain('Auffällige Zahlenmuster')
  expect(markdown).toContain('keine Betrugsvorwürfe')
  // Only the disclaimer may mention misconduct; the record itself must not accuse.
  expect(markdown).not.toMatch(/Betrug(?!svorwürfe)|Fälschung/i)
  expect(validateScientificAudit({ ...flagged, integrity: [{ kind: 'fraud' as never, detail: 'x' }] }))
    .toEqual(['Unbekannter Integritätshinweis: fraud. Automatische Flags erzeugen keine Betrugsetiketten.'])
})

test('missing raw data and disclosed simulations are captured as limitations', () => {
  const simulation = record({
    studyDesign: 'Simulationsstudie (offengelegt)',
    integrity: [{ kind: 'disclosed_simulation', detail: 'Autoren beschreiben die Daten als Simulation.' }],
    missingData: ['Rohdaten nicht verfügbar'],
    limitations: ['Ergebnisse gelten nur für das simulierte Modell.'],
  })
  expect(validateScientificAudit(simulation)).toEqual([])
  const markdown = scientificAuditToMarkdown(simulation)
  expect(markdown).toContain('Simulation offengelegt')
  expect(markdown).toContain('- Rohdaten nicht verfügbar')
  expect(markdown).toContain('- Ergebnisse gelten nur für das simulierte Modell.')
})

test('conflicting findings keep the explicit conflicting type and unknown ratings', () => {
  const conflicting = record({
    finding: { type: 'conflicting', summary: 'Zwei Kohortenstudien widersprechen sich.' },
    quality: { study_design: { rating: 'limited', note: 'Nur Beobachtungsdaten.' } },
  })
  expect(validateScientificAudit(conflicting)).toEqual([])
  const markdown = scientificAuditToMarkdown(conflicting)
  expect(markdown).toContain('Typ: Widersprüchliche Befunde')
  expect(markdown).toContain('| Replikation | unbekannt |')
  expect(markdown).toContain('| Übertragbarkeit | unbekannt |')
})

test('rendering is deterministic and reuses the knowledge-card evidenceStatus values', () => {
  const value = record({ finding: { type: 'partially_confirmed', summary: 'Effekt nur für Teilgruppe.' } })
  expect(scientificAuditToMarkdown(value)).toBe(scientificAuditToMarkdown(record({
    finding: { type: 'partially_confirmed', summary: 'Effekt nur für Teilgruppe.' },
  })))
  expect(value.verification).toBe('unverified')
  expect(value.verification).toBeTypeOf('string')
})

test('validation reports structural problems deterministically', () => {
  expect(validateScientificAudit(record({ claim: ' ' }))).toEqual(['Behauptung fehlt.'])
  expect(validateScientificAudit(record({ source: { kind: 'doi', canonical: '', retrievedAt: '' } })))
    .toEqual(['Quelle ohne kanonische Kennung.'])
  expect(validateScientificAudit(record({ source: { kind: 'unknown', canonical: null, retrievedAt: '02.01.2027' } })))
    .toEqual(['Abrufdatum muss ein Datum im Format JJJJ-MM-TT sein.'])
  expect(validateScientificAudit(record({ quality: { relevance: { rating: 'unknown' } } as never })))
    .toEqual(['Unbekannte Qualitätsdimension: relevance.'])
  expect(validateScientificAudit(record({ finding: { type: 'proven', summary: '' } as never })))
    .toEqual(['Unbekannter Befundtyp.'])
  expect(validateScientificAudit(record({ integrity: [{ kind: 'retraction', detail: ' ' }] })))
    .toEqual(['Integritätshinweis retraction ohne Beschreibung.'])
})

test('never silently truncates a PMID or stores URL credentials', () => {
  for (const text of ['PMID 1234567890', 'PMID 123invalid', 'https://user:test@example.org/']) {
    expect(normalizeAuditSource(text).kind).toBe('unknown')
  }
})
