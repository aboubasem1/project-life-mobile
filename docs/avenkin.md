# Avenkin mit LifeOS verbinden

1. LifeOS per HTTPS öffnen und in Einstellungen → Geräte den Geräte-Sync koppeln. Erst den aktuellen Tag synchronisieren.
2. Unter Integrationen → Ray-Ban Meta · Avenkin die Adresse kopieren. In Avenkin einen MCP-Server mit Streamable HTTP anlegen.
3. Optional das Vorlesen offener Tagesaufgaben erlauben. „Header-Wert kopieren“ antippen. In Avenkin als Headernamen Authorization verwenden und den kopierten Wert unverändert als Header-Wert einfügen. Bearer und Leerzeichen sind enthalten. Speichern und „Discover Tools“ wählen. Niemals den Sync-Schlüssel weitergeben.
4. Zuerst am iPhone testen. „Speichere eine Notiz in LifeOS mit dem Text CoolPod testen.“ Nach dem Sync Kurznotiz und Journal prüfen. „Lege für morgen in LifeOS die Aufgabe Kühlzeit messen an.“ Im morgigen Tagesplan prüfen. Mit Leserecht „Welche Tagesaufgaben sind morgen noch offen?“
5. Danach dieselben Tests mit gekoppelter Brille durchführen. Für eine Bildnotiz erst eine Beschreibung erzeugen lassen, prüfen und ausdrücklich als Text speichern. Keine automatischen Kamera-Uploads.

Der Token gilt sieben Tage. Zum Erneuern erneut kopieren und in der App ersetzen. Das Abschalten der Checkbox betrifft nur neu erzeugte Tokens. Bereits ausgestellte Tokens verlieren beim Entfernen des zugrunde liegenden Geräteschlüssels auf dem Server oder bei Ablauf ihre Wirkung. Bei Weitergabe können andere bis dahin Einträge hinzufügen und mit Leserecht die offenen Aufgabentitel eines angefragten Tages abrufen. Keine vertraulichen Inhalte diktieren. Die App und ihr gewählter Modellanbieter können Inhalte erhalten.

## Schnittstelle

POST /api/integrations/avenkin/mcp mit application/json. JSON-RPC über zustandslose HTTP-Anfragen, kein dauerhafter SSE-Stream und kein OAuth-Login. Unterstützt initialize, notifications/initialized, ping, tools/list und tools/call. Getestet mit simulierten Anfragen. Der öffentliche Avenkin-Client nutzt HTTP mit einem frei konfigurierbaren Header und meldet beim Start 2024-11-05. Die installierte App und die Geräte müssen separat verifiziert werden.

- lifeos_note übernimmt text bis 550 Zeichen ins heutige Journal und die Kurznotiz.
- lifeos_task übernimmt title bis 180 Zeichen und optional day als today, tomorrow oder YYYY-MM-DD. Die Aufgabe landet als Tagesanker im bestehenden Webhook-System.
- lifeos_agenda benötigt Leserecht. Ergebnis sind Anzahl und maximal 20 offene Tagesanker mit jeweils bis zu 180 Zeichen. Keine Kalendertermine. Zeitzone Europe/Berlin.

Gleiche Schreibvorgänge innerhalb von 15 Sekunden werden pro Serverprozess zusammengefasst. Kein globaler Schutz bei mehreren Instanzen oder Neustart. Keine Zugangsdaten, Header oder Mitschnitte in Fehlerberichte aufnehmen.

## Agentenaufträge (opt-in)

Per Sprache Aufträge an OpenCode und Hermes geben und den Stand abfragen. Kein Merge, kein Deployment, keine Schlüssel.

### Einschalten

1. In LifeOS unter Integrationen → Ray-Ban Meta · Avenkin → „Agenten per Sprache“ die Raum-ID kopieren und als GitHub-Secret `AVENKIN_AGENT_ROOM_ID` speichern. Das nächste Deployment überträgt sie auf den Server. Zusätzlich nötig ist das Secret `REPO_ADMIN_TOKEN`: ein Fine-grained Token nur für dieses Repository mit Actions, Contents und Pull requests (lesen und schreiben). Der Server bekommt es als `GITHUB_ADMIN_TOKEN`, der Ablauf öffnet damit den Pull Request.
2. Das Agentenrecht ankreuzen, neuen Header-Wert kopieren, in Avenkin ersetzen und „Discover Tools“ wählen. Alte Tokens können keine Aufträge geben.

Ausschalten: Wert in der geschützten Serverumgebung leeren und die API neu starten. Das Löschen des GitHub-Secrets allein reicht nicht, weil ein Deployment fehlende Werte unverändert lässt.

### Werkzeuge

- `lifeos_agent_submit`: Ziel, Auftrag bis 2.000 Zeichen und Bestätigung. Höchstens fünf neue Aufträge in 24 Stunden. Gleicher Auftrag am selben Tag wird nicht doppelt gestartet.
- `lifeos_agent_list`: die letzten zehn Aufträge mit Name und aktuellem Stand, für „Was gibt's Neues?“.
- `lifeos_agent_status`: ein einzelner Auftrag über seine ID.

### Weg für OpenCode

Ohne eigenen Paperclip-Agenten startet der Auftrag den vorhandenen Ablauf `ai-change.yml`: OpenCode ändert nur `projectdashboardv1/`, Typen, Tests und Build werden geprüft, danach entsteht ein Pull Request. `ready_for_review` heißt geprüft und bereit, nicht live. **Auftrag, Name und Ergebnis sind auf GitHub öffentlich.**

### Weg über Paperclip (Hermes, optional OpenCode)

Zusätzlich nötig: `AVENKIN_PAPERCLIP_URL` (private HTTPS-Adresse), `AVENKIN_PAPERCLIP_TOKEN`, `AVENKIN_PAPERCLIP_COMPANY_ID` und die Agenten-ID. Ist `AVENKIN_OPENCODE_AGENT_ID` gesetzt, hat Paperclip Vorrang. Nur aktive Agenten bekommen Arbeit. **Offen:** Paperclip hört nur auf dem Host selbst, der API-Container erreicht es nicht. Dafür fehlt noch ein eigenes Netz zwischen beiden Diensten.

Gespeichert werden Auftrags-ID, Ziel, Prüfsumme, Versandstand und die externe Kennung. Bei OpenCode enthält sie die ersten Wörter des Auftrags. Bricht der Versand ab, gilt der Auftrag als `uncertain` und wird nie automatisch wiederholt.
