# Document review and health monitoring

In the default Capture sheet, start with an empty draft. Choose a UTF-8 TXT, Markdown or Docling JSON export. Review and edit the text before saving to Inbox. The importer skips the Capture decision request. Normal LifeOS sync applies after saving. Docling JSON tables follow the text blocks, sorted by row and column within each table. Spanning cells appear once. Empty column gaps and the original page layout are not preserved. Verify values against the source. No PDF upload, OCR service or automated deadline creation is enabled here.

Limits are 512 KiB and 30,000 characters. Up to four distinct German-format euro amounts and four dates near deadline terms are shown as hints. Verify against the original. The parser does not resolve relative deadlines or decide which balance is owed.

Run the monitor from a separate Node 22+ host with `node tools/lifeos-monitor.mjs`. Default target is the production OVH API. Set LIFEOS_ORIGIN to an HTTPS origin for staging. The optional KUMA_PUSH_URL must be a private HTTPS push URL from Uptime Kuma. Keep it in the scheduler secret store. Schedule every minute with a push timeout of at least 150 seconds. Exit code 1 means a dependency or push failed. A configured provider is not proof of a paid transcription request succeeding.

Run `node --test tools/lifeos-monitor.test.mjs` and from projectdashboardv1 run `npm test -- src/lib/lifeos/documentReview.test.ts`. For rollback revert the feature commit and remove any external scheduler. No database migration.
