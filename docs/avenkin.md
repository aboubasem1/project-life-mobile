# Avenkin mit LifeOS verbinden

1. LifeOS per HTTPS öffnen und in Einstellungen → Geräte den Geräte-Sync koppeln. Erst den aktuellen Tag synchronisieren.
2. Unter Integrationen → Ray-Ban Meta · Avenkin die Adresse kopieren. In Avenkin einen MCP-Server mit Streamable HTTP anlegen.
3. Optional das Vorlesen offener Tagesaufgaben erlauben. „Header-Wert kopieren“ antippen. In Avenkin als Headernamen Authorization verwenden und den kopierten Wert unverändert als Header-Wert einfügen. Bearer und Leerzeichen sind enthalten. Speichern und „Discover Tools“ wählen. Niemals den Sync-Schlüssel weitergeben.
4. Zuerst am iPhone testen. „Speichere eine Notiz in LifeOS mit dem Text CoolPod testen.“ Nach dem Sync den Eingang prüfen. „Lege für morgen in LifeOS die Aufgabe Kühlzeit messen an.“ Im morgigen Tagesplan prüfen. Mit Leserecht „Welche Tagesaufgaben sind morgen noch offen?“
5. Danach dieselben Tests mit gekoppelter Brille durchführen. Für eine Bildnotiz erst eine Beschreibung erzeugen lassen, prüfen und ausdrücklich als Text speichern. Keine automatischen Kamera-Uploads.

Der Token gilt ein Jahr. „Alle Zugänge sperren“ in LifeOS beendet sofort alle bisherigen Tokens, danach einen neuen kopieren. Das Abschalten der Checkbox betrifft nur neu erzeugte Tokens. Bereits ausgestellte Tokens verlieren beim Sperren oder bei Ablauf ihre Wirkung. Bei Weitergabe können andere bis dahin Einträge hinzufügen und mit Leserecht die offenen Aufgabentitel eines angefragten Tages abrufen. Keine vertraulichen Inhalte diktieren. Die App und ihr gewählter Modellanbieter können Inhalte erhalten.

## Schnittstelle

POST /api/integrations/avenkin/mcp mit application/json. JSON-RPC über zustandslose HTTP-Anfragen, kein dauerhafter SSE-Stream und kein OAuth-Login. Unterstützt initialize, notifications/initialized, ping, tools/list und tools/call. Getestet mit simulierten Anfragen. Der öffentliche Avenkin-Client nutzt HTTP mit einem frei konfigurierbaren Header und meldet beim Start 2024-11-05. Die installierte App und die Geräte müssen separat verifiziert werden.

- lifeos_inbox legt text bis 550 Zeichen in den Eingang. Standard für „Notiz“, „Idee“ und „Merk dir“. Ohne Bereich, also privat.
- lifeos_note übernimmt text bis 550 Zeichen ins heutige Journal und die Kurznotiz. Nur für „Journal“ oder „Tagebuch“.
- lifeos_task übernimmt title bis 180 Zeichen und optional day als today, tomorrow oder YYYY-MM-DD. Die Aufgabe landet als Tagesanker im bestehenden Webhook-System.
- lifeos_agenda benötigt Leserecht. Ergebnis sind Anzahl und maximal 20 offene Tagesanker mit jeweils bis zu 180 Zeichen. Keine Kalendertermine. Zeitzone Europe/Berlin.

Gleiche Schreibvorgänge innerhalb von 15 Sekunden werden pro Serverprozess zusammengefasst. Kein globaler Schutz bei mehreren Instanzen oder Neustart. Keine Zugangsdaten, Header oder Mitschnitte in Fehlerberichte aufnehmen.

## Agentenaufträge (opt-in)

Per Sprache Änderungen an LifeOS (App und Server) oder Fragen zum Code beauftragen. Der Agent arbeitet im Ablauf `ai-change.yml` auf Wegwerf-Maschinen von GitHub, nicht auf dem Server und nicht in Paperclip. Dort fehlt dem Agenten das Repository, und unbeaufsichtigte Läufe bleiben an Rückfragen hängen.

**Auftrag, Name und Antwort sind auf GitHub öffentlich.** E-Mail-Adressen und lange Nummern lehnt LifeOS ab, alles andere liegt beim Besitzer.

### Einschalten

1. GitHub-Secret `AVENKIN_AGENT_ROOM_ID`: die Raum-ID des Besitzers. `off` schaltet alles ab.
2. GitHub-Secret `VOICE_ACTIONS_TOKEN`: Fine-grained Token nur für dieses Repository, nur mit dem Recht Actions (lesen und schreiben). Der Server bekommt es als `GITHUB_ADMIN_TOKEN`. Vor Ablauf erneuern.
3. Repository → Settings → Actions → General → „Allow GitHub Actions to create and approve pull requests“ einschalten. Ohne das liegt die geprüfte Änderung nur als Branch bereit.
4. LifeOS deployen. `infrastructure/scripts/server.sh status` muss `VOICE_ROOM=set CODING=http_200 CAN_START=yes` zeigen, dazu das Ablaufdatum des Tokens.
5. In LifeOS das Agentenrecht ankreuzen, neuen Header-Wert in Avenkin einsetzen, „Discover Tools“.

### Abos

Sprachaufträge laufen mit `engine=abo`: zuerst Claude Code über das Claude-Abo (Secret `CLAUDE_CODE_OAUTH_TOKEN`, erzeugt mit `claude setup-token`, ein Jahr gültig). Fehlt es, ist das Limit erreicht oder scheitert der Lauf, übernimmt OpenCode Go (Secret `OPENCODE_GO_API_KEY`). Danach ist Schluss, es gibt keinen Rückfall auf bezahltes Guthaben. In der OpenCode-Konsole muss „Use balance“ aus sein. Das Codex-Abo ist hier nicht möglich: OpenAI schließt die Anmeldung per `auth.json` für öffentliche Repositories aus.

Gesperrt bleiben Workflows, `infrastructure/`, Docker-Dateien, Abhängigkeiten und `.env`.

### Ablauf

- `lifeos_agent_submit`: nach ausdrücklichem Ja. Kein Arbeitslimit, nur ein Schutz gegen Schleifen bei 100 Aufträgen in 24 Stunden. Derselbe Auftrag am selben Tag startet nicht doppelt.
- `lifeos_agent_list`: die letzten fünf Aufträge mit vorlesbarem Stand. Mit `check=true` nur die Verbindungsprüfung.
- `lifeos_agent_status`: ein Auftrag mit der Antwort des Agenten. `latest` meint den letzten.

Stände: `queued`, `in_progress`, `ready_for_review` (geprüft, nicht live), `answered` (Frage beantwortet, nichts geändert), `failed` mit Grund, `not_started`, `cancelled`. Die Arbeit des Agenten endet spätestens nach 70 Minuten. Live geht eine Änderung erst, wenn der Besitzer den Pull Request in GitHub zusammenführt.

Die Kennung wird vor dem Versand gespeichert. Ist der Versand unklar, klärt die nächste Statusabfrage, ob der Lauf existiert. Es wird nie automatisch wiederholt.

### Hermes über Paperclip

Optional, zurzeit aus. Braucht `AVENKIN_PAPERCLIP_URL`, `AVENKIN_PAPERCLIP_TOKEN`, `AVENKIN_PAPERCLIP_COMPANY_ID` und `AVENKIN_HERMES_AGENT_ID`. `server.sh connect-voice` richtet nur die Verbindung zu Paperclip ein. Der jetzige Hermes-Agent macht aus jedem Auftrag eine Wissenskarte, deshalb bleibt die Agenten-ID leer.

## Morning Gate und Abend-Gate

In LifeOS zuerst den Tag synchronisieren. Unter Integrationen die Gate-Berechtigung zusätzlich zu den bisherigen Rechten auswählen. Den neuen Header in Avenkin einsetzen und Discover Tools ausführen. Alte Tokens erhalten keinen Gate-Zugriff. Wer diesen neuen Token hat, kann auch persönliche Texte und Gesundheitsangaben aus den Gates abrufen, Einträge schreiben und den Tag abschließen. App und Modellanbieter können die Daten verarbeiten.

- „Starte das Morning Gate. Lies mir immer nur den aktuellen Punkt vor und warte auf meine Antwort.“
- „Setze das Abend-Gate fort.“ Zum Pausieren keine Antwort senden. Ein erneuter Start fragt den offenen Punkt ab.
- Die Brille bestätigt einzelne absolvierte Schritte. Timer laufen nicht über MCP. Für eine Einnahme die tatsächlich eingenommene hinterlegte Dosis bestätigen. Der letzte Abendschritt benötigt eine ausdrückliche Bestätigung zum Tagesabschluss.
- Abendnotizen landen im Eingang. Persönliche Inhalte nur mit bewusst gewähltem Anbieter diktieren. Nach Mitternacht gilt der neue Berliner Kalendertag.

Das Tool lifeos_gate liefert für gate morning oder evening die nächste Frage. Nur die Antwort auf den aktuellen cursor wird angenommen. Bei saved false erneut nachfragen. Sprachsteuerung und Bildschirm möglichst nacheinander verwenden und beim Wechsel synchronisieren.
