# Jo Orchestrator

**Status:** IMPLEMENTED (deterministic Phase-1 routing; provider-ready)

Jo distinguishes:

| Route | Meaning | Status |
|---|---|---|
| CAPTURE | Log data | IMPLEMENTED (existing decision engine) |
| QUERY | Ask about history / Knowledge | IMPLEMENTED (retrieval over LifeOS Knowledge with source refs) |
| CHANGE | System change intent | IMPLEMENTED |
| SUGGEST | Ask for improvement ideas | PARTIAL (classified + adaptation suggestions) |
| EXPERIMENT | Temporary variant | IMPLEMENTED (engine; Jo can open experiment hypothesis) |

## System change flow

Natural language → intent → context → ChangeSpec → validate → risk → preview UI → approve → Change Engine apply → events → history → undo.

Universal Capture / Jo FAB is the primary input. Model output never mutates the DB directly.

## How to use

1. Open **Jo AI** (capture).
2. Say e.g. `Energy only belongs in Morning and Evening Gate. Remove it from NOW.`
3. Review the compact **LifeOS Update** preview.
4. Tap **Übernehmen**, then **Rückgängig** if needed.

Developer debug: `?adaptiveDev=1` shows ChangeSpec JSON in the preview sheet.

## Jo Chat (Stufe 1)

Erreichbar über „Mehr → Jo fragen“, die Suche oder den Reiter „Fragen“ im Erfassen. Das Gerät muss gekoppelt sein.

| Weg | Bedingung |
|---|---|
| Nur Fundstellen | Private Frage oder privater Treffer, reine Suche, Gratis-Modell nicht verfügbar |
| Gratis-Modell | Nicht private Fragen. OpenRouter, Preis 0, ohne Training |
| `gpt-6-luna` | „Kostenlos“ aus. Nicht private Fragen automatisch, wenn kein Gratis-Modell antwortet. Private Fragen nur einzeln bestätigt. Zusammen höchstens 2 € im Monat (`PAID_MONTHLY_EUR`), auf dem Server im Budgetbuch geprüft |

- Regeln: `server/jo-policy.ts`. Privat sind Health, Relationships, Finanzen, Einträge ohne Bereich und Texte mit privaten Begriffen. Pro Eintrag änderbar unter „Bearbeiten → Jo-Fragen an Gratis-Modelle“. Die Begriffsliste erkennt nicht jede private Frage.
- Eine Folgefrage zu etwas Privatem gilt ebenfalls als privat. „Neues Thema, nicht privat“ hebt nur diese Vererbung auf, nie die festen Regeln.
- Jev bekommt nur den Text nicht privater Fragen, nie Einträge.
- Der Schalter liegt in `lifeos_jo_settings` und wird auf dem Server geprüft. Verlauf in `lifeos_jo_turns`, enthalten in den Datenbanksicherungen.
- Gratis-Modelle kommen nur aus `https://openrouter.ai/api/v1/models?zdr=true` mit Preis 0. Jede Anfrage verlangt `data_collection: deny` (kein Training) und Höchstpreis 0. `zdr: true` in der Anfrage würde die zweite Gruppe sperren. Einige Anbieter dürfen Texte zur Missbrauchsprüfung speichern („Safety Retention“). Das ist seit 26.12.2026 ausdrücklich erlaubt, weil das einzige streng speicherfreie Modell (`z-ai/glm-5.3:free`) dauerhaft überlastet war. Lehnt ein Modell ab, folgt das nächste.
- Secret `OPENROUTER_API_KEY`. Ohne Schlüssel zeigt Jo nur Fundstellen. Optional Variable `JO_FREE_MODELS` mit Modell-IDs in Wunschreihenfolge.
- Modell und Preise für bezahlte Antworten stehen in `PAID_MODEL` in `server/jo-models.ts` und müssen zusammen geändert werden.
- Ablauftests brauchen eine leere PostgreSQL-Datenbank: `JO_TEST_DATABASE_URL=postgres://… npx vitest run ../server/jo-chat.test.ts`. Ohne diese Variable werden sie übersprungen.
- Nach jedem Deployment prüft `infrastructure/scripts/jo-check.mjs` den laufenden Chat in einem Wegwerfraum: Privates bleibt auf dem Server, „Kostenlos“ sperrt bezahlte Modelle, fremde Geräte werden abgewiesen. Ein Verstoß lässt das Deployment rot werden, die Version bleibt aktiv. Fehlt das Gratis-Modell, gibt es nur eine Warnung.

## Gemeinsames Gedächtnis (Stufe 2)

Claude, ChatGPT und eigene Agenten lesen das LifeOS-Wissen und schlagen Neues vor. Verwaltung unter „Einstellungen → Integrationen → Agenten“, Vorschläge im Eingang.

- MCP-Adresse: `https://<LifeOS>/api/mcp` mit `memory_search`, `memory_read` und `memory_propose` (`server/memory-mcp.ts`).
- Anmeldung für Claude und ChatGPT: OAuth 2.1 mit PKCE und automatischer Registrierung (`server/agent-oauth.ts`). Die Anmeldeseite zeigt nur einen Code. Der Inhaber gibt ihn auf einem gekoppelten Gerät ein und legt die Rechte fest. Rückleitungen gehen nur an `claude.ai`, `claude.com`, `chatgpt.com` und Programme auf dem eigenen Computer.
- Programme ohne Anmeldefenster (Hermes, Paperclip) bekommen einen Schlüssel, der nur einmal angezeigt wird. Gespeichert werden nur Prüfsummen.
- Rechte pro Agent: vorschlagen, private Einträge lesen (anfangs aus), Bereiche. „Trennen“ beendet den Zugang sofort. Privat ist, was `isPrivateDoc` in `server/jo-policy.ts` so einstuft. Gesperrte Einträge behandelt der Server, als gäbe es sie nicht.
- Vorschläge liegen in `lifeos_memory_proposals`. Erst „Übernehmen“ auf einem gekoppelten Gerät macht daraus Wissen, mit Agent als Quelle und Status „unverified“. Ohne Bereich gilt der Eintrag als privat. Verworfenes kann nicht noch einmal vorgeschlagen werden.
- Vorhandene Erinnerungen lassen sich als Text einfügen und werden ebenfalls Vorschläge.
- Datenbanktests: `JO_TEST_DATABASE_URL=postgres://… npx vitest run ../server/agents.test.ts`. Nach jedem Deployment prüft `jo-check.mjs` die Zugriffsregeln am laufenden Server.
- Noch offen: LifeOS holt Ergebnisse aus Paperclip nicht selbst ab. Der Hermes-Agent ist pausiert.
