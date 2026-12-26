# Jo Chat Stufe 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reiter „Fragen“ in Jo AI mit Verlauf, Quellen, Modellwahl, Datenschutzregel und Schalter „Kostenlos“.

**Architecture:** Reine Regeln in `jo-policy.ts`, Modellaufrufe in `jo-models.ts`, Ablauf und Speicherung in `jo-chat.ts` hinter dem vorhandenen Sync-Router. Das Wissen kommt aus dem synchronisierten LifeOS-Stand, nicht aus dem Suchindex, weil der Index gelöschte Einträge behält und keinen Lebensbereich kennt.

**Tech Stack:** Node 22, PostgreSQL 17, React 19, Vitest. Keine neuen Pakete.

**Spec:** `docs/superpowers/specs/2026-12-26-jo-chat-design.md`

## Global Constraints

- Schalter „Kostenlos“ steht pro Raum in der Datenbank, Standard an. Der Server entscheidet, nicht der Request.
- Private Fragen und Einträge erreichen weder Gratis-Anbieter noch Jev.
- Bezahlt nur nach eigener Bestätigung pro Antwort, über `OPENAI_API_KEY`, gebucht im Monatsbudget.
- Bezahltes Modell: `gpt-6-luna`, 0,10 $ Eingabe und 0,50 $ Ausgabe je Million Tokens (OpenAI-Preisliste, 26.12.2026). `gpt-4o-mini` und `gpt-4.1-mini` enden laut OpenAI am 14.01.2027.
- Gratis: OpenRouter mit `provider.data_collection=deny`, `provider.zdr=true`, `max_price` 0. Nur Modelle mit Preis 0.
- Kein stiller Wechsel zu einem bezahlten Modell. Protokolle enthalten keine Fragen, Antworten oder Schlüssel.
- Texte der Oberfläche auf Deutsch.

## Entscheidungen

- Ein Verlauf pro Raum. „Verlauf löschen“ beginnt neu.
- Eine Frage ist privat, wenn ihr Text private Begriffe enthält oder ein privater Eintrag mindestens halb so gut passt wie der beste Treffer. Schwächere private Treffer werden weggelassen. Folgefragen ohne eigenen freigegebenen Treffer erben „privat“.
- Schwierige Fragen beantwortet in Stufe 1 ebenfalls das Gratis-Modell mit dem Hinweis auf „Genauer beantworten“. Codex folgt in Stufe 3.
- „Merken“ öffnet das vorhandene Erfassen mit der Antwort. Gespeichert wird erst dort.

## Review Focus

- Doppelt gesendete Frage oder doppelt bestätigter Kauf: höchstens ein Modellaufruf.
- Gerät ohne Sync: verständlicher Hinweis statt Fehlercode.
- Verbindungsabbruch während der Antwort: Antwort erscheint nach erneutem Öffnen.
- Anweisungen in einem gespeicherten Eintrag: bleiben Inhalt.
- Gratis-Anbieter meldet Kosten: Weg wird gesperrt und gemeldet.

---

### Task 1: Regeln

**Files:** Create `server/jo-policy.ts`, Test `server/jo-policy.test.ts`; Modify `projectdashboardv1/src/lib/lifeos/{types,store,memory,knowledgeRank}.ts`

**Interfaces, produces:**
- `KnowledgeItem.privacy?: 'private' | 'shareable'`, ebenso auf `KnowledgeDoc`
- `isPrivateText(text: string): boolean`
- `isPrivateDoc(doc: KnowledgeDoc): boolean`
- `selectContext(docs: KnowledgeDoc[], question: string, previousPrivate: boolean): { private: boolean; hits: KnowledgeDoc[]; shareable: KnowledgeDoc[] }`
- `chooseRoute(input: { private: boolean; freeReady: boolean; lookup: boolean; hits: number }): 'sources' | 'free'`

- [ ] Tests: Health, Relationships, kein Bereich, Finanzthema privat; Work teilbar; `shareable` hebt auf; `private` sperrt; Frage „Wie viel Schulden habe ich?“ privat; schwacher privater Treffer fällt weg; Folgefrage erbt privat; private Frage ergibt immer `sources`.
- [ ] Implementieren, `npx vitest run ../server/jo-policy.test.ts` grün, Commit.

### Task 2: Modellwege

**Files:** Create `server/jo-models.ts`, Test `server/jo-models.test.ts`; Modify `server/ai-provider.ts` (`withReservation` exportieren)

**Interfaces, produces:**
- `assessQuestion(question, fetchImpl?): Promise<{ available: boolean; difficulty: 'simple'|'medium'|'hard'; need: 'lifeos'|'general'|'lookup' }>`
- `freeConfigured(): boolean`, `askFree(messages, fetchImpl?): Promise<{ content: string; model: string }>`
- `paidConfigured(): boolean`, `paidCeilingEur(): number`, `askPaid(messages, roomId, fetchImpl?): Promise<{ content: string; model: string; costEur: number }>`

- [ ] Tests: Jev erhält nur den Fragetext; Ausfall ergibt mittel; Gratis-Request trägt die drei Schutzfelder; Modelle mit Preis über 0 fallen raus; gemeldete Kosten sperren den Weg; `askPaid` bucht vor dem Aufruf.
- [ ] Implementieren, Tests grün, Commit.

### Task 3: Ablauf und Speicherung

**Files:** Create `server/jo-chat.ts`, Test `server/jo-chat.test.ts`; Modify `server/database.ts`, `server/sync-router.ts`, `projectdashboardv1/vite.config.ts`

**Interfaces, produces:** `GET /api/jo`, `DELETE /api/jo`, `PUT /api/jo/settings {freeOnly}`, `POST /api/jo/ask {id, question}`, `POST /api/jo/paid {id, turnId}`. Antwort: `{ ok, freeOnly, freeReady, paid: { ready, maxEur, model }, turns: JoTurn[] }`.

- [ ] Tests gegen echtes PostgreSQL (übersprungen ohne `JO_TEST_DATABASE_URL`): Schalter an blockiert `/paid` mit 409 ohne Modellaufruf; Health-Frage löst keinen externen Aufruf aus; doppelte `id` und paralleles `/paid` ergeben einen Aufruf; Ausfälle enden mit Fundstellen; Budgetgrenze 402; fremder Raum 403; Löschen leert nur den eigenen Raum.
- [ ] Implementieren, Tests grün, Commit.

### Task 4: Oberfläche

**Files:** Create `projectdashboardv1/src/lib/jo-chat.ts`, `src/views/lifeos/JoChat.tsx`; Modify `CaptureSheet.tsx`, `App.tsx`, `KnowledgeDetailView.tsx`, `launch.css`

- [ ] Reiter „Erfassen | Fragen“ nur im Standardmodus. Schalter, Verlauf, Quellen, Modell und Kosten, „Genauer beantworten“ mit Preis und Empfänger, „Merken“, Mikrofon, Löschen.
- [ ] Eintrag bearbeiten: Auswahl „Für Gratis-Modelle: Automatisch / Freigeben / Sperren“.
- [ ] Im Browser in Telefongröße mit nachgestellten Anbietern prüfen, Commit.

### Task 5: Betrieb

**Files:** Modify `docker-compose.yml`, `.github/workflows/deploy-ovh.yml`, `docs/jo-orchestrator.md`

- [ ] `OPENROUTER_API_KEY` durchreichen, Dokumentation, alle Tests, Typecheck, Lint und Build. Echte Gratis-Modellliste prüfen. Kein Deployment ohne Freigabe.
