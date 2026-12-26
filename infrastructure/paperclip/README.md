# Paperclip auf OVH testen

Entwurf für einen einzelnen privaten Test auf demselben Linux-Host wie LifeOS. Kein automatischer Start. Die Grenzen sind lokale Versuchsparameter, keine garantierten Herstelleranforderungen.

1. Im Ordner infrastructure/paperclip auf dem OVH-Host `sh check.sh` im Leerlauf und während einer typischen Reel-Verarbeitung ausführen. Bei STOP pausieren. Die Prüfung erwartet 2 CPUs, 2048 MiB verfügbaren RAM, 10 GiB freien Docker-Speicher, moderate Last und einen freien Port 3100. Bei mehreren Docker-Dateisystemen auch den Image-Speicher prüfen. Vor dem Test den LifeOS-Status und den Sicherungsstand prüfen.
2. Erst nach Freigabe das offizielle Image ghcr.io/paperclipai/paperclip für die Hostarchitektur auswählen. Den geprüften Digest inklusive sha256: als PAPERCLIP_DIGEST exportieren. Zwei verschiedene dauerhafte Zufallswerte für BETTER_AUTH_SECRET und PAPERCLIP_TOOL_ACTION_SIGNING_SECRET im Secret Manager hinterlegen und in die Sitzung laden. Jeweils 32 zufällige Bytes als Hex. Keine Schlüssel in Git oder Chat.
3. `docker compose -f compose.yaml config --quiet` und danach `docker compose -f compose.yaml up -d`. Eigenes Volume und Netz, eingebettete Datenbank, kein Zugriff über LifeOS-Volumes oder Docker-Socket. Kein Modellschlüssel im Pilot. Port nur auf dem Host. Über einen SSH-Tunnel mit lokaler Weiterleitung von 3100 auf 127.0.0.1:3100 verbinden. Unter http://localhost:3100 den ersten Admin anlegen und die Instanz beanspruchen. Prüfen, dass ein privates Browserfenster ohne Anmeldung keinen Zugriff auf Projektdaten hat.
4. Über 15 Minuten mit `docker stats --no-stream`, `free -m` und LifeOS /api/health beobachten. Bei LifeOS-Fehler, OOM, Neustart oder unter 768 MiB MemAvailable abbrechen. `docker compose -f compose.yaml down` entfernt den Testcontainer und erhält die Daten. Erst nach stabilem Test einen externen Agenten mit kleinem Kostenlimit separat planen. Kein automatischer Anschluss an LifeOS.
5. Vor einem Dauerbetrieb Wiederherstellung des Volumes und der Secrets testen. Keine öffentlichen Ports oder Änderungen am LifeOS-Proxy erforderlich.

Quellen: https://docs.paperclip.ing/reference/deploy/docker/ und https://docs.paperclip.ing/reference/deploy/deployment-modes/

## Vorhandenes Sicherungspaket prüfen

Mit einem vertrauenswürdigen Paketverzeichnis lässt sich die Rücksicherung unabhängig vom Produktionscontainer starten. Auf einem Linux-Host mit Bash, Python 3, Docker und Compose aus dem Repository ausführen:

```sh
bash infrastructure/paperclip/verify-app-restore.sh --from-bundle "$BUNDLE_DIR"
```

BUNDLE_DIR auf das tatsächlich wiederhergestellte Verzeichnis setzen. Das Paket enthält private Betriebsdaten und Secrets. Zugriff auf den Betreiber beschränken. Erforderlich sind die im Paket referenzierte Paperclip-Image-Version für dieselbe Architektur, das PostgreSQL-18-Client-Image und ausreichend freier Speicher. Fehlende Images müssen aus der Registry verfügbar sein. Prüfsummen erkennen Übertragungsfehler. Für die Herkunft eines externen Pakets ist zusätzlich eine vertrauenswürdige Quelle erforderlich.

Der Test validiert fünf Paketbestandteile, prüft die Compose-Konfiguration und startet eine temporäre Instanz mit eigenem Volume und deaktiviertem Netzwerk. Erfolg verlangt einen gesunden Dienst, einen eingerichteten Admin und drei erwartete Projekte. Nach dem Test werden Testcontainer und Testvolume entfernt. Dies ist eine Wiederherstellungsprobe. Die Umschaltung des privaten Benutzerzugangs ist ein eigener Betriebsschritt.

Am 23.12.2026 mit einem bereits gespeicherten Paket auf OVH erfolgreich geprüft. [Prüflauf](https://github.com/aboubasem1/project-life-mobile/actions/runs/51231958401)

## Hermes

Der Adapter `hermes_local` ist im offiziellen Paperclip-Image enthalten, das Programm `hermes` nicht. `install-hermes.sh` bindet Hermes 0.19.0 nur lesend in die bestehende Instanz ein. Das Image und damit `verify-app-restore.sh` bleiben unverändert.

- Ablauf: Sicherung mit isolierter Rücksicherungsprobe, Installation neben den aktiven Dateien, Neustart, Prüfung. Bei einem Fehler startet die vorherige Konfiguration.
- Start über den Workflow „Paperclip Hermes“.
- Alle Compose-Befehle der Instanz brauchen danach zusätzlich `-f hermes.yaml`. Ohne diese Datei startet Paperclip ohne Hermes.
- `hermes.yaml` setzt außerdem `restart: unless-stopped`. Am 25.12.2026 blieb Paperclip nach einem Neustart des Servers aus.
- Rückbau: `docker compose --env-file pilot.env -f compose.yaml -f tailnet.yaml up -d`.
- Modell: `anthropic/claude-haiku-5.5` über OpenRouter mit `data_collection: deny`. Der Schlüssel kommt aus dem GitHub-Secret `PAPERCLIP_OPENROUTER_API_KEY` und liegt in `/paperclip/.hermes/.env`.
- Kosten: Sie zählen weder in LifeOS noch in Paperclip. Deshalb nimmt das Startprogramm nur einen Schlüssel mit eigener Ausgabengrenze bis 15 USD an und liest sie vorher bei OpenRouter aus.
- Die Firma steht in Paperclip auf `subscription_only`. Paperclip erkennt den Schlüssel nicht, weil er nur Hermes bekannt ist. Der Einsatz braucht deshalb eine bewusste Freigabe des Inhabers.
- Agent: `infrastructure/hermes/hermes-reels-agent.json`. Er hat keinen Shell-, Datei- oder Webzugriff. Das Startprogramm setzt die Aufgabe nach einer Antwort auf `done`, sonst wiederholt Paperclip den Lauf.
- LifeOS: Das Startprogramm schlägt jede fertige Karte über `memory_propose` vor. Sie wartet im Eingang auf den Inhaber. Der Schlüssel (`PAPERCLIP_LIFEOS_AGENT_KEY`, in LifeOS unter „Integrationen → Agenten“ erzeugt) steht dem Modell nicht zur Verfügung. Scheitert der Vorschlag, bleibt die Karte in Paperclip, der Lauf wird nicht wiederholt.
- Einschalten: Workflow „Paperclip Hermes test“. Der Inhaber bestätigt ihn innerhalb von zehn Minuten in Paperclip. Nach einem bestandenen Testlauf bleibt Hermes an. Sonst wird er pausiert und verliert beide Schlüssel.
- Ausschalten: den Agenten in Paperclip pausieren. Aufgaben, die während der Pause zugewiesen wurden, starten danach nicht von selbst.
