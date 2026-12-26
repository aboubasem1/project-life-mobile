# Biotech Research / Knowledge extension

Status: foundation only. No live adapters, jobs, persistence changes, or automated investment actions are enabled by this change.

## Existing architecture to reuse

- `projectdashboardv1/src/views/lifeos/KnowledgeView.tsx`: existing library, topic/tag filters, processing and detail views. Use `research:biotech` and `research:<kind>` tags; no separate primary navigation.
- `projectdashboardv1/src/lib/lifeos/types.ts`: `KnowledgeItem` already supports `research`, source URL, evidence status, privacy, user notes, relations and timestamps.
- `knowledgeRank.ts` / `server/knowledge-index.ts`: existing local search and room-scoped PostgreSQL full-text index. Keep approved records in the same store; do not make a second search engine.
- `knowledgeGraph.ts`: link papers, patents, trials and organization notes as knowledge-to-knowledge relations only after explicit acceptance. Link opportunities to projects / decisions / tasks through existing callbacks.
- `docs/reel-knowledge-workflow.md`: reuse review semantics, worker reliability patterns, private state and audit. Do not send research metadata through video transcription jobs.
- Existing provider orchestration (JEV, DeepInfra if configured) is optional. Fetch, deduplicate and rank metadata deterministically first.

## Information architecture

Wissen → Forschungsansicht (filtered knowledge library) → Quellen / Patente / Studien / Organisationen / Opportunities. Existing detail view shows source, notes and links. Add a research inbox before publication; only approved source cards appear in Knowledge. A dashboard should show last successful fetch, unreviewed updates and next action, not pretend data is current. No separate login, databases, vector store, or navigation system.

## Source registry and feed priorities

| Source | Purpose | Planned cadence |
|---|---|---|
| [Europe PMC](https://europepmc.org/RestfulWebService) | papers/preprints, publication metadata | daily |
| [Crossref REST](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) | DOI canonicalization, publisher metadata, corrections | daily or lookup |
| [ClinicalTrials.gov API](https://clinicaltrials.gov/data-api/about-api) | trial registrations and status changes | daily |
| [EPO OPS](https://www.epo.org/en/searching-for-patents/data/web-services/ops) | publications, patent families, legal events | weekly |
| [European Patent Register](https://register.epo.org/) | verify European legal events | on demand |
| [WIPO PATENTSCOPE](https://patentscope.wipo.int/) | international application search | manual first |
| [SEC EDGAR](https://data.sec.gov/) | US public-company filings | daily, on configured watchlist |
| University technology-transfer / investor-relations sites | licensing and spin-off announcements | manual first; opt-in RSS or official feeds only |

Use supported APIs rather than scraping. Confirm licensing, access and quotas before enabling adapters. EPO OPS authentication is server-only; no secrets in the browser or repo. Patent publication can lag filing; absence of a match is not freedom to operate. Patent status is jurisdiction- and date-specific; application/publication does not establish grant, enforceability or ownership. Licensing rights must be verified separately. Full texts only when rights allow; otherwise public metadata, short paraphrases and primary links. Metadata-only scope: do not collect or generate biological protocols, strain engineering instructions, sequences or experimental optimization details. No patient records. No purchases, outreach or financial transactions by automation.

## Data contract and workflow

1. User-defined private watchlist: id, name, topic, approved queries, provider allowlist, cadence, room owner, enabled, last successful check, last error, cursor. Default disabled until configured.
2. Fetch bounded metadata in server worker; allowlisted provider URLs only; timeout, retry/backoff, rate limits, conditional requests when supported. Strictly validate payloads and size. Treat source text as untrusted data, never agent instructions.
3. Normalize `ResearchSource` (kind, provider, externalId, title, source URL, observed/published dates, evidence level, optional legal-status snapshot). Keep raw provenance and aliases, not copies of full texts. DOI, NCT and patent publication IDs yield canonical IDs. Keep patent families as clusters, not merged legal records. Crosswalk DOI-less aliases only on verified identity; no fuzzy title-only merging.
4. Store candidates with room-scoped uniqueness `(room_id, canonical_key)`, versions and observation records. Compute `researchRevision` for meaningful changes; repeated observation alone is not new. Separate source records from review states; source changes trigger a fresh review rather than silently updating approved knowledge. Keep durable audit history, cursor and job lock; transactionally upsert metadata and advance cursor only on success. Never delete on empty/failed response.
5. Review state: new → unclear / due → approved or archived. Imported source is evidence of publication, not proof of its conclusions. Distinguish preprint, preclinical, clinical, regulatory and commercial milestones. Show safety, contradictory evidence and missing data, not just upside.
6. Existing Knowledge collection gets an approved `researchKnowledgeDraft` with private/source-only defaults and stable ID. A transaction/unique constraint must make retries idempotent and preserve edited notes, existing items and explicit deletes. Draft conversion alone does not write or sync anything. Do not send private content to free external AI providers.
7. Optional opportunity record links evidence sources, owner/access route, thesis, disconfirming evidence, next milestone, decision and review date. Keep analyst ratings with rationale and source timestamps. `assessOpportunity` returns a triage score and data coverage, not a financial recommendation or success probability. Unknown critical evidence/access produces no score; unresolved critical risk blocks escalation. Score ranges are adjustable hypotheses, not clinical or investment metrics.
8. Alerts for material changes only: new relevant paper, registered/changed trial, patent publication/legal event, confirmed licensing or financing announcement, correction/retraction. Batch into daily digest, with source link, change and next verification. No false alerts on unchanged polling.

## Delivery sequence / acceptance

A. Foundation (this change): typed records, deterministic identifiers/revision, private review-approved draft mapping, triage scoring and regression tests. No active sources.
B. Next: use existing server auth and PostgreSQL migration conventions to add room-scoped watchlists, candidate/revision/job storage and one Europe PMC or Crossref adapter; implement cursor, rate limits, retries, authenticated API and tests (including two-room isolation).
C. Add ClinicalTrials.gov and EPO OPS; test fixtures for corrected records, DOI variants, separate patent jurisdictions and legal-status changes. Source outage must not clear existing records. No credentials in test fixtures.
D. Add minimal Research filter and inbox inside Knowledge with mobile-safe layout; explicit approve and idempotent publish; link to existing projects and decisions. Verify reload, two-device sync, explicit deletion and private defaults. Preserve existing Reel workflow and routing.
E. Add opportunity review and digest only after reliable fetch + audit. A user can pause/delete watchlists, dismiss alerts and change factors. No automatic investments or recommendations as facts.

Run the repository's existing `typecheck`, `test`, `build`, `build:server` and mobile smoke test before merge/deploy. Test the metadata module in isolation; a passing isolated test does not imply integration or live provider access. Enable adapters one at a time after credentials and user-authorized budget limits are configured; production deployment only after review.
