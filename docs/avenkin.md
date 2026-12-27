# Avenkin mit LifeOS verbinden

1. LifeOS per HTTPS öffnen und in Einstellungen → Geräte den Geräte-Sync koppeln. Erst den aktuellen Tag synchronisieren.
2. Unter Integrationen → Ray-Ban Meta · Avenkin die Adresse kopieren. In Avenkin einen MCP-Server mit Streamable HTTP anlegen.
3. Optional das Vorlesen offener Tagesaufgaben erlauben. „Header-Wert kopieren“ antippen. In Avenkin als Headernamen Authorization verwenden und den kopierten Wert unverändert als Header-Wert einfügen. Bearer und Leerzeichen sind enthalten. Speichern und „Discover Tools“ wählen. Niemals den Sync-Schlüssel weitergeben.
4. Zuerst am iPhone testen. „Speichere eine Notiz in LifeOS mit dem Text CoolPod testen.“ Nach dem Sync den Eingang prüfen. „Lege für morgen in LifeOS die Aufgabe Kühlzeit messen an.“ Im morgigen Tagesplan prüfen. Mit Leserecht „Welche Tagesaufgaben sind morgen noch offen?“
5. Danach dieselben Tests mit gekoppelter Brille durchführen. Für eine Bildnotiz erst eine Beschreibung erzeugen lassen, prüfen und ausdrücklich als Text speichern. Keine automatischen Kamera-Uploads.

Der Token gilt sieben Tage. Zum Erneuern erneut kopieren und in der App ersetzen. Das Abschalten der Checkbox betrifft nur neu erzeugte Tokens. Bereits ausgestellte Tokens verlieren beim Entfernen des zugrunde liegenden Geräteschlüssels auf dem Server oder bei Ablauf ihre Wirkung. Bei Weitergabe können andere bis dahin Einträge hinzufügen und mit Leserecht die offenen Aufgabentitel eines angefragten Tages abrufen. Keine vertraulichen Inhalte diktieren. Die App und ihr gewählter Modellanbieter können Inhalte erhalten.

## Schnittstelle

POST /api/integrations/avenkin/mcp mit application/json. JSON-RPC über zustandslose HTTP-Anfragen, kein dauerhafter SSE-Stream und kein OAuth-Login. Unterstützt initialize, notifications/initialized, ping, tools/list und tools/call. Getestet mit simulierten Anfragen. Der öffentliche Avenkin-Client nutzt HTTP mit einem frei konfigurierbaren Header und meldet beim Start 2024-11-05. Die installierte App und die Geräte müssen separat verifiziert werden.

- lifeos_inbox legt text bis 550 Zeichen in den Eingang. Standard für „Notiz“, „Idee“ und „Merk dir“. Ohne Bereich, also privat.
- lifeos_note übernimmt text bis 550 Zeichen ins heutige Journal und die Kurznotiz. Nur für „Journal“ oder „Tagebuch“.
- lifeos_task übernimmt title bis 180 Zeichen und optional day als today, tomorrow oder YYYY-MM-DD. Die Aufgabe landet als Tagesanker im bestehenden Webhook-System.
- lifeos_agenda benötigt Leserecht. Ergebnis sind Anzahl und maximal 20 offene Tagesanker mit jeweils bis zu 180 Zeichen. Keine Kalendertermine. Zeitzone Europe/Berlin.

Gleiche Schreibvorgänge innerhalb von 15 Sekunden werden pro Serverprozess zusammengefasst. Kein globaler Schutz bei mehreren Instanzen oder Neustart. Keine Zugangsdaten, Header oder Mitschnitte in Fehlerberichte aufnehmen.

## Agentenaufträge (opt-in)

The existing capture/agenda tokens cannot dispatch work. Enable the optional agent permission on a paired device, copy the new token and run Discover Tools again. The server exposes the three agent tools only when configured for the owner's room. Without configuration the old MCP behaviour is unchanged.

Configure the existing API container through its protected environment, never in Git: AVENKIN_AGENT_ROOM_ID (exact owner room), AVENKIN_PAPERCLIP_URL (`http://paperclip:3100` on the shared container network, or a private HTTPS origin), AVENKIN_PAPERCLIP_TOKEN (key of a separate agent, never an admin key), AVENKIN_PAPERCLIP_COMPANY_ID, AVENKIN_OPENCODE_AGENT_ID and/or AVENKIN_HERMES_AGENT_ID. Only an enabled existing agent is accepted. Verify network access from the API container and installed Paperclip API compatibility. Keep agent budgets and production approvals in force; no new services are required.

Example: “Beauftrage OpenCode, eine kleine nicht-private UI-Verbesserung auf einem separaten Branch vorzubereiten. Frage mich vorher nach Bestätigung.” Then “Welche Sprachaufträge habe ich?” and “Wie ist der Status von [Auftrags-ID]?” No merge, production deployment, secret changes or private context. Dispatch acknowledgement is not proof of completed work.

Only the job identifier, target, fingerprint, dispatch state and remote issue ID are stored in LifeOS; the confirmed brief is sent to Paperclip. The new scope is explicitly requested, expires with the existing seven-day token lifetime, and the server room setting acts as a kill switch. Five new jobs per rolling 24-hour window. Identical brief/target/day requests are coalesced with a durable reservation. If a timeout occurs after submission, the job is marked uncertain (or submitting if the process crashes); never automatically repeat it. Check the matching LifeOS Voice ID in Paperclip manually before proceeding.

Before release: confirm scope isolation, CI and a bounded live test on a non-production branch with the existing agent. Status is read-only and currently structural; detailed results remain in Paperclip. Physical glasses test remains separate.

### Switch it on

1. Deploy LifeOS. This creates the container network `lifeos-agents`. The feature stays off.
2. Run `infrastructure/scripts/server.sh connect-voice`. It prints a link that the owner approves in Paperclip within ten minutes. If the company asks about new agents, the owner then also approves "LifeOS Voice" under approvals. The script finds the owner's room through the LifeOS key that Hermes already has in Paperclip. It takes over the host names allowed so far, joins Paperclip to the network (and goes back if it does not become healthy), creates the agent "LifeOS Voice" with a key, resumes the OpenCode agent and stores the settings in the protected LifeOS environment. Running it again replaces the key.
3. Check the private Paperclip access, deploy LifeOS again, copy a new token with the agent permission and run Discover Tools.

`install-hermes.sh` does not know `lifeos-voice.yaml`: run `connect-voice` again afterwards. The Hermes reels agent has no web or file access and turns every brief into a knowledge card, so it is not connected. Leave AVENKIN_HERMES_AGENT_ID empty until a suitable agent exists.

GitHub secrets of the same names are optional and win over the values on the server. Switch off: set the secret AVENKIN_AGENT_ROOM_ID to `off` and deploy again, or revoke the key in Paperclip for an immediate stop.

A clear refusal by Paperclip (400, 401, 403, 404, 422) releases the reservation. Only unclear results stay marked as uncertain.


## Morning Gate und Abend-Gate

In LifeOS zuerst den Tag synchronisieren. Unter Integrationen die Gate-Berechtigung zusätzlich zu den bisherigen Rechten auswählen. Den neuen Header in Avenkin einsetzen und Discover Tools ausführen. Alte Tokens erhalten keinen Gate-Zugriff. Wer diesen neuen Token hat, kann auch persönliche Texte und Gesundheitsangaben aus den Gates abrufen, Einträge schreiben und den Tag abschließen. App und Modellanbieter können die Daten verarbeiten.

- „Starte das Morning Gate. Lies mir immer nur den aktuellen Punkt vor und warte auf meine Antwort.“
- „Setze das Abend-Gate fort.“ Zum Pausieren keine Antwort senden. Ein erneuter Start fragt den offenen Punkt ab.
- Die Brille bestätigt einzelne absolvierte Schritte. Timer laufen nicht über MCP. Für eine Einnahme die tatsächlich eingenommene hinterlegte Dosis bestätigen. Der letzte Abendschritt benötigt eine ausdrückliche Bestätigung zum Tagesabschluss.
- Abendnotizen landen im Eingang. Persönliche Inhalte nur mit bewusst gewähltem Anbieter diktieren. Nach Mitternacht gilt der neue Berliner Kalendertag.

Das Tool lifeos_gate liefert für gate morning oder evening die nächste Frage. Nur die Antwort auf den aktuellen cursor wird angenommen. Bei saved false erneut nachfragen. Sprachsteuerung und Bildschirm möglichst nacheinander verwenden und beim Wechsel synchronisieren.
