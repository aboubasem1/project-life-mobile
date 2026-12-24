# Avenkin mit LifeOS verbinden

1. LifeOS per HTTPS öffnen und in Einstellungen → Geräte den Geräte-Sync koppeln. Erst den aktuellen Tag synchronisieren.
2. Unter Integrationen → Ray-Ban Meta · Avenkin die Adresse kopieren. In Avenkin einen MCP-Server mit Streamable HTTP anlegen.
3. Optional das Vorlesen offener Tagesaufgaben erlauben. Dann den Token kopieren und ausschließlich im Bearer-Feld verwenden. Bei einem eigenen Header lautet der Headername Authorization und der Wert besteht aus Bearer, einem Leerzeichen und dem Token. Niemals den Sync-Schlüssel weitergeben. Unterstützt die App keine Header, abbrechen und den iOS-Kurzbefehl in [SYNC.md](../projectdashboardv1/SYNC.md) nutzen.
4. Zuerst am iPhone testen. „Speichere eine Notiz in LifeOS mit dem Text CoolPod testen.“ Nach dem Sync Kurznotiz und Journal prüfen. „Lege für morgen in LifeOS die Aufgabe Kühlzeit messen an.“ Im morgigen Tagesplan prüfen. Mit Leserecht „Welche Tagesaufgaben sind morgen noch offen?“
5. Danach dieselben Tests mit gekoppelter Brille durchführen. Für eine Bildnotiz erst eine Beschreibung erzeugen lassen, prüfen und ausdrücklich als Text speichern. Keine automatischen Kamera-Uploads.

Der Token gilt sieben Tage. Zum Erneuern erneut kopieren und in der App ersetzen. Das Abschalten der Checkbox betrifft nur neu erzeugte Tokens. Bereits ausgestellte Tokens verlieren beim Entfernen des zugrunde liegenden Geräteschlüssels auf dem Server oder bei Ablauf ihre Wirkung. Bei Weitergabe können andere bis dahin Einträge hinzufügen und mit Leserecht die offenen Aufgabentitel eines angefragten Tages abrufen. Keine vertraulichen Inhalte diktieren. Die App und ihr gewählter Modellanbieter können Inhalte erhalten.

## Schnittstelle

POST /api/integrations/avenkin/mcp mit application/json. JSON-RPC über zustandslose HTTP-Anfragen, kein dauerhafter SSE-Stream und kein OAuth-Login. Unterstützt initialize, notifications/initialized, ping, tools/list und tools/call. Getestet mit simulierten Anfragen. Avenkin-Transport und Geräte müssen separat verifiziert werden.

- lifeos_note übernimmt text bis 550 Zeichen ins heutige Journal und die Kurznotiz.
- lifeos_task übernimmt title bis 180 Zeichen und optional day als today, tomorrow oder YYYY-MM-DD. Die Aufgabe landet als Tagesanker im bestehenden Webhook-System.
- lifeos_agenda benötigt Leserecht. Ergebnis sind Anzahl und maximal 20 offene Tagesanker mit jeweils bis zu 180 Zeichen. Keine Kalendertermine. Zeitzone Europe/Berlin.

Gleiche Schreibvorgänge innerhalb von 15 Sekunden werden pro Serverprozess zusammengefasst. Kein globaler Schutz bei mehreren Instanzen oder Neustart. Keine Zugangsdaten, Header oder Mitschnitte in Fehlerberichte aufnehmen.
