# YO Orchestrator

In der App heißt der Assistent **YO** (früher Jo). Dateinamen, Adressen, Variablen und Datenbankfelder behalten `jo`.

**Status:** IMPLEMENTED (deterministic Phase-1 routing; provider-ready)

YO distinguishes:

| Route | Meaning | Status |
|---|---|---|
| CAPTURE | Log data | IMPLEMENTED (existing decision engine) |
| QUERY | Ask about history / Knowledge | IMPLEMENTED (retrieval over LifeOS Knowledge with source refs) |
| CHANGE | System change intent | IMPLEMENTED |
| SUGGEST | Ask for improvement ideas | PARTIAL (classified + adaptation suggestions) |
| EXPERIMENT | Temporary variant | IMPLEMENTED (engine; YO can open experiment hypothesis) |

## System change flow

Natural language → intent → context → ChangeSpec → validate → risk → preview UI → approve → Change Engine apply → events → history → undo.

Universal Capture / YO FAB is the primary input. Model output never mutates the DB directly.

## How to use

1. Open **YO AI** (capture).
2. Say e.g. `Energy only belongs in Morning and Evening Gate. Remove it from NOW.`
3. Review the compact **LifeOS Update** preview.
4. Tap **Übernehmen**, then **Rückgängig** if needed.

Developer debug: `?adaptiveDev=1` shows ChangeSpec JSON in the preview sheet.

## YO Chat (Stufe 1)

Erreichbar über das YO-Icon im Header, die Suche oder den Reiter „Fragen“ im Erfassen. Der iPhone-Kurzbefehl öffnet `#/heute?action=yo`; eine Frage wird erst beim Senden gestellt. Das Gerät muss gekoppelt sein.

Antwortstil: Präzise (Standard), ELI5, Interaktiv oder Deep Dive. Die Auswahl wird lokal auf dem Gerät gespeichert und bei jeder Anfrage bzw. erneuten Antwort mitgesendet. Der Server akzeptiert nur diese vier Werte; Kosten, Einwilligung, Datenfreigabe und Modellrouting bleiben unverändert. Interaktiv bietet bei geeigneten Antworten eine validierte Auswahlfrage mit lokalem Feedback ohne weitere Modellanfrage. Unpassende oder ungültige Ausgaben bleiben normaler Text. Über „Agenten“ erreichst du die bestehenden Integrationen, über „Coding“ die separat geschützte Developer-Konsole. Die Links führen selbst keine Aufträge aus.

| Weg | Bedingung |
|---|---|
| Nur Fundstellen | Private Frage oder privater Treffer, reine Suche, Gratis-Modell nicht verfügbar |
| Gratis-Modell | Letzte Möglichkeit für nicht private Fragen. OpenRouter, Preis 0, ohne Training |
| `gpt-6-luna` | „Kostenlos“ aus. Nicht private Fragen automatisch, wenn das ChatGPT-Abo nicht antwortet. Private Fragen nur einzeln bestätigt. Zusammen höchstens 2 € im Monat (`PAID_MONTHLY_EUR`), auf dem Server im Budgetbuch geprüft |

- Regeln: `server/jo-policy.ts`. Privat sind Health, Relationships, Finanzen, Einträge ohne Bereich und Texte mit privaten Begriffen. Pro Eintrag änderbar unter „Bearbeiten → YO-Fragen an Gratis-Modelle“. Die Begriffsliste erkennt nicht jede private Frage.
- Eine Folgefrage zu etwas Privatem gilt ebenfalls als privat. „Neues Thema, nicht privat“ hebt nur diese Vererbung auf, nie die festen Regeln.
- Jev bekommt nur den Text nicht privater Fragen, nie Einträge.
- Der Schalter liegt in `lifeos_jo_settings` und wird auf dem Server geprüft. Verlauf in `lifeos_jo_turns`, enthalten in den Datenbanksicherungen.
- Gratis-Modelle kommen nur aus `https://openrouter.ai/api/v1/models?zdr=true` mit Preis 0. Jede Anfrage verlangt `data_collection: deny` (kein Training) und Höchstpreis 0. `zdr: true` in der Anfrage würde die zweite Gruppe sperren. Einige Anbieter dürfen Texte zur Missbrauchsprüfung speichern („Safety Retention“). Das ist seit 26.12.2026 ausdrücklich erlaubt, weil das einzige streng speicherfreie Modell (`z-ai/glm-5.3:free`) dauerhaft überlastet war. Lehnt ein Modell ab, folgt das nächste.
- Secret `OPENROUTER_API_KEY`. Ohne Schlüssel zeigt YO nur Fundstellen. Optional Variable `JO_FREE_MODELS` mit Modell-IDs in Wunschreihenfolge.
- Modell und Preise für bezahlte Antworten stehen in `PAID_MODEL` in `server/jo-models.ts` und müssen zusammen geändert werden.
- Ablauftests brauchen eine leere PostgreSQL-Datenbank: `JO_TEST_DATABASE_URL=postgres://… npx vitest run ../server/jo-chat.test.ts`. Ohne diese Variable werden sie übersprungen.
- Nach jedem Deployment prüft `infrastructure/scripts/jo-check.mjs` den laufenden Chat in einem Wegwerfraum: Privates bleibt auf dem Server, „Kostenlos“ sperrt bezahlte Modelle, fremde Geräte werden abgewiesen. Ein Verstoß lässt das Deployment rot werden, die Version bleibt aktiv. Fehlt das Gratis-Modell, gibt es nur eine Warnung.

### Status quo

„Status quo“, „Status quo LifeOS“ oder „Status quo alle“ beantwortet der Server selbst aus den Projekten (`server/jo-status.ts`). Kein Modell sieht die Projektdaten, auch nicht später über den Verlauf. Die Änderung bezieht sich auf die letzte solche Antwort, die noch im Verlauf steht.

### Claude als Ersatz, Modellwahl, Kontingente

- Claude antwortet im Chat nur über die offizielle API (`ANTHROPIC_API_KEY`), nie über die Anmeldung von Claude Code auf dem Host: Die ist für Claude Code gedacht, nicht für eigene Apps. Ohne Schlüssel fehlen die Schalter.
- Zwei Schalter, beide zuerst aus: „Claude als Ersatz“ und „Auch für Privates“. „Kostenlos“ sperrt beide. Claude teilt sich das Monatslimit mit den anderen bezahlten Antworten.
- Reihenfolge: ChatGPT-Abo, Claude, bezahltes Modell, Gratis-Modelle. Private Fragen: ChatGPT-Abo, Claude, sonst nur Fundstellen.
- Die Schwierigkeit wählt Modell und Aufwand. Private Fragen beurteilt nur `judgeLocally`, kein Dienst.
- „Kontingente“ (`server/jo-limits.ts`) zeigt nur, was ein Anbieter wirklich meldet. Ein Restwert ist nicht bekannt und wird nicht geschätzt.

### Coding aus YO

Mit „Coding“ am Eingabefeld oder „Code: …“ wird die Nachricht ein Auftrag. `server/jo-code.ts` gibt ihn über einen lokalen Socket an die Schleuse auf dem Host (`infrastructure/gate/gate.py`). Dort arbeitet Claude, bei einem Limit Codex, abgeschottet in einer Kopie des Repos, immer nur ein Auftrag gleichzeitig.

- Die Schleuse kennt nur starten, lesen, stoppen und entfernen. Kein Port, keine freien Befehle, kein GitHub-Zugang. Der Kernel sagt ihr, wer anfragt, nur die LifeOS-API bekommt Antwort.
- „Veröffentlichen“ schickt genau die gezeigte Änderung (Prüfsumme) an den Workflow `yo-change.yml`. Der prüft sie und öffnet einen Pull Request. Zusammenführen und damit live stellen bleibt beim Inhaber.
- Auftrag und Antwort gehen nicht zu GitHub und nicht in spätere Fragen an ein Modell. Der Auftrag geht an Anthropic oder OpenAI.
- Einschalten: `server.sh gate-on`. Ohne Schleuse fehlt „Coding“ in YO.

### Mehrere Chats

Jede Frage trägt eine `chatId`. Verlauf, Zusammenhang und die geerbte Privat-Einstufung gelten nur innerhalb eines Chats. Fragen von vor dem 01.01.2027 haben keine und stehen zusammen im Chat `legacy`. `GET /api/jo?chat=<id>` öffnet einen Chat, ohne Angabe den neuesten. `DELETE /api/jo?chat=<id>` löscht einen, ohne Angabe alle. Antworten dürfen einfache Gliederung enthalten (`jo-format.ts`), sie werden nie als HTML ausgegeben.

## Gemeinsames Gedächtnis (Stufe 2)

Claude, ChatGPT und eigene Agenten lesen das LifeOS-Wissen und schlagen Neues vor. Verwaltung unter „Einstellungen → Integrationen → Agenten“, Vorschläge im Eingang.

- MCP-Adresse: `https://<LifeOS>/api/mcp` mit `memory_search`, `memory_read` und `memory_propose` (`server/memory-mcp.ts`).
- Anmeldung für Claude und ChatGPT: OAuth 2.1 mit PKCE und automatischer Registrierung (`server/agent-oauth.ts`). Die Anmeldeseite zeigt nur einen Code. Der Inhaber gibt ihn auf einem gekoppelten Gerät ein und legt die Rechte fest. Rückleitungen gehen nur an `claude.ai`, `claude.com`, `chatgpt.com` und Programme auf dem eigenen Computer.
- Programme ohne Anmeldefenster (Hermes, Paperclip) bekommen einen Schlüssel, der nur einmal angezeigt wird. Gespeichert werden nur Prüfsummen.
- Rechte pro Agent: vorschlagen, private Einträge lesen (anfangs aus), Bereiche. „Trennen“ beendet den Zugang sofort. Privat ist, was `isPrivateDoc` in `server/jo-policy.ts` so einstuft. Gesperrte Einträge behandelt der Server, als gäbe es sie nicht.
- Vorschläge liegen in `lifeos_memory_proposals`. Erst „Übernehmen“ auf einem gekoppelten Gerät macht daraus Wissen, mit Agent als Quelle und Status „unverified“. Ohne Bereich gilt der Eintrag als privat. Verworfenes kann nicht noch einmal vorgeschlagen werden.
- Schwarmwissen (`server/agent-swarm.ts`): `swarm_read` und `swarm_note` sind das gemeinsame Arbeitsprotokoll der Agenten (begonnen, fertig, gelernt, blockiert). Die neueste Notiz einer Aufgabe ist ihr Stand: Was ein Agent begonnen hat, kann 24 Stunden lang kein anderer beginnen. „Status quo“ in YO zeigt laufende Agenten-Arbeit. Pro Agent einzuschalten, anfangs aus. Notizen gelten ohne Bestätigung, sind aber kein Wissen, verschwinden nach 90 Tagen und lassen sich in LifeOS löschen. Wer private Einträge lesen oder nichts vorschlagen darf, kann nur mitlesen. `server.sh connect-swarm` verbindet Codex, Claude Code und OpenCode in Orca. Für OpenCode ergänzt es die geschützten Regeln um LifeOS. Nach einer Neuinstallation von Venice noch einmal starten.
- Vorhandene Erinnerungen lassen sich als Text einfügen und werden ebenfalls Vorschläge.
- Datenbanktests: `JO_TEST_DATABASE_URL=postgres://… npx vitest run ../server/agents.test.ts`. Nach jedem Deployment prüft `jo-check.mjs` die Zugriffsregeln am laufenden Server.
- Noch offen: LifeOS holt Ergebnisse aus Paperclip nicht selbst ab. Der Hermes-Agent ist pausiert.

## ChatGPT-Abo in YO (Stufe 3)

YO nutzt das ChatGPT-Abo (Plus oder Pro) des Inhabers über „Sign in with ChatGPT“. Verwaltung unter „Einstellungen → Integrationen → ChatGPT-Abo“.

| Frage | Weg |
|---|---|
| Nicht privat | Abo, dann bezahlt (nur wenn „Kostenlos“ aus ist), dann Gratis-Modell. Springt eines ein, nennt YO den Grund |
| Privat | Nur Fundstellen. Nach einmaliger Zustimmung das Abo, nie ein anderer Anbieter |

- Der Container `chatgpt` (`server/chatgpt-http.ts`, `server/chatgpt-service.ts`) hält die Anmeldung im Volume `chatgpt_data`. Er hat keinen öffentlichen Port, keinen Zugang zur Datenbank und keine Schlüssel. Das Volume ist absichtlich in keiner Sicherung: Nach einem Verlust genügt eine neue Anmeldung.
- Die Anmeldung läuft einmal auf einem Computer mit `chatgpt-login.mjs` und einem 15 Minuten gültigen Code. Das Programm verschlüsselt das Ergebnis für den Dienst. Die LifeOS-API leitet es nur weiter und kann es nicht lesen.
- Ein Server gehört zu einem LifeOS-Raum. Der erste verbundene Raum behält das Abo, bis er es trennt. Andere Räume erreichen es nicht. OpenAI verbietet, ein Abo für andere zu nutzen.
- Bei erreichtem Limit pausiert YO 15 Minuten. LifeOS wechselt nicht selbst auf Credits. Ob ChatGPT nach dem Limit Credits verwendet, stellt der Inhaber unter https://chatgpt.com/settings/usage ein.
- Modell: das erste, das OpenAI für das Konto anbietet. `CHATGPT_MODEL` in der geschützten Server-Umgebung wählt ein anderes aus derselben Liste.
- Grundlagen: https://developers.openai.com/siwc/token-sharing-open-source und https://openai.com/policies/sign-in-with-chatgpt-terms/
- Trennen beendet die Sitzung bei OpenAI, löscht die Zugangsdaten und nimmt die Zustimmung für Privates zurück.
