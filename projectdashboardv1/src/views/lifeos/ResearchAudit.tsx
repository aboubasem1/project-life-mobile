import './ResearchAudit.css'
import { useId, useState } from 'react'
import { CheckRow, Segmented } from '../../components/IosControls'
import type { KnowledgeItem } from '../../lib/lifeos/types'
import {
  auditFindingLabels, auditIntegrityLabels, auditQualityDimensions, auditQualityLabels,
  createScientificAudit, scientificAuditToMarkdown, validateScientificAudit,
  type AuditFindingType, type AuditIntegrityKind, type AuditQualityRating,
} from '../../lib/lifeos/scientificAudit'

export function ResearchAudit({ item, onSave }: { item: KnowledgeItem; onSave: (notes: string) => void }) {
  const name = useId()
  const [claim, setClaim] = useState(item.title)
  const [source, setSource] = useState(item.sourceUrl || item.source)
  const [finding, setFinding] = useState<AuditFindingType>('unknown')
  const [flag, setFlag] = useState<AuditIntegrityKind | ''>('')
  const [preview, setPreview] = useState('')
  const [error, setError] = useState('')
  const notes = item.notes ?? ''
  const duplicate = Boolean(preview && notes.includes(preview))

  function prepare(data: FormData) {
    const field = (key: string) => String(data.get(key) ?? '').trim()
    const audit = createScientificAudit({
      id: item.id, now: new Date().toISOString(), claim, sourceInput: source,
      claimLocator: field('locator'), studyDesign: field('design'),
    })
    if (!audit.source.canonical) return setError('Bitte DOI, PMID oder eine öffentliche URL angeben.')
    audit.source.retrievedAt = field('date')
    audit.finding = { type: finding, summary: field('result') }
    if (flag) audit.integrity.push({ kind: flag, detail: field('detail') })
    if (field('limits')) audit.limitations.push(field('limits'))
    if (field('missing')) audit.missingData.push(field('missing'))
    audit.quality = quality
    const errors = validateScientificAudit(audit)
    if (errors.length) return setError(errors.join(' '))
    setPreview(scientificAuditToMarkdown(audit))
  }

  const [quality, setQuality] = useState<Partial<Record<typeof auditQualityDimensions[number], { rating: AuditQualityRating }>>>({})
  return (
    <details className="knowledge-article">
      <summary style={{ minHeight: 44, cursor: 'pointer' }}>Quelle prüfen</summary>
      <p>Lokale Dokumentation ohne Quellenabruf. Der Prüfstatus der Karte bleibt unverändert.</p>
      <form className="research-audit" onChange={() => { setError(''); setPreview('') }}
        onSubmit={event => { event.preventDefault(); prepare(new FormData(event.currentTarget)) }}>
        <label>Aussage<textarea required rows={2} value={claim} onChange={event => setClaim(event.target.value)} /></label>
        <label>DOI, PMID oder öffentliche URL<input required value={source} onChange={event => setSource(event.target.value)} /></label>
        <details>
          <summary>Fundstelle und Studienqualität</summary>
          <label>Fundstelle<input name="locator" /></label>
          <label>Abgerufen am<input type="date" name="date" /></label>
          <label>Studiendesign<input name="design" /></label>
          {auditQualityDimensions.map(key => (
            <Segmented<AuditQualityRating> key={key} label={auditQualityLabels[key]}
              options={[{ id: 'unknown', label: 'Offen' }, { id: 'adequate', label: 'Gut' },
                { id: 'limited', label: 'Mittel' }, { id: 'poor', label: 'Gering' }]}
              value={quality[key]?.rating ?? 'unknown'}
              onChange={rating => setQuality(current => ({ ...current, [key]: { rating } }))} />
          ))}
          <label>Einschränkungen<input name="limits" /></label>
          <label>Fehlende Daten<input name="missing" /></label>
        </details>
        <details>
          <summary>Integritätshinweis</summary>
          <CheckRow name={name} label="Kein Hinweis erfasst" checked={!flag} onSelect={() => setFlag('')} />
          {(Object.keys(auditIntegrityLabels) as AuditIntegrityKind[]).map(key =>
            <CheckRow key={key} name={name} label={auditIntegrityLabels[key]} checked={flag === key} onSelect={() => setFlag(key)} />)}
          {flag && <label>Begründung<input key={flag} name="detail" /></label>}
        </details>
        <details>
          <summary>Befund · {auditFindingLabels[finding]}</summary>
          {(Object.keys(auditFindingLabels) as AuditFindingType[]).map(key =>
            <CheckRow key={key} name={name + '-finding'} label={auditFindingLabels[key]} checked={finding === key} onSelect={() => setFinding(key)} />)}
        </details>
        <label>Zusammenfassung<textarea name="result" rows={2} required /></label>
        {error && <p role="alert">{error}</p>}
        {!preview ? <button className="secondary-button" type="submit">Vorschau prüfen</button> : (
          <>
            <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', minWidth: 0 }}>{preview}</pre>
            {duplicate ? <p role="status">Bereits in den Notizen.</p> :
              <button type="button" className="primary-button" onClick={() => onSave([notes, preview].filter(Boolean).join('\n\n'))}>
                Zu Notizen hinzufügen
              </button>}
          </>
        )}
      </form>
    </details>
  )
}
