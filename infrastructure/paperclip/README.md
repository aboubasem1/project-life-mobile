# Hermes · Analyse

Zweiter Hermes-Agent in Paperclip. Er beantwortet Fragen zum Code und zu nicht privaten LifeOS-Einträgen. Der Agent für Reels bleibt unverändert.

| | |
|---|---|
| Lesen | `main` dieses öffentlichen Repositorys, nicht private Einträge in LifeOS |
| Gesperrt | Shell, Dateien auf dem Server, Web, Schreiben, Vorschlagen, Deployment |
| Grenzen | 20 Schritte und 10 Minuten pro Lauf, gemeinsames Monatslimit mit dem Reels-Agenten |
| Datenweg | Gelesene Inhalte gehen an OpenRouter, beim Ausweichen an OpenCode Go |

Die Werkzeuge stehen in `lifeos-read/`. Den LifeOS-Schlüssel sieht das Modell nicht.

## Einrichten

1. In LifeOS unter „Einstellungen → Integrationen → Agenten“ den Schlüssel „Hermes Analyse“ erstellen und kopieren.
2. Beim neuen Agenten „vorschlagen“ und private Einträge ausschalten. Mit mehr Rechten bricht die Einrichtung ab.
3. Den Schlüssel auf GitHub in der Umgebung `production` als Secret `PAPERCLIP_LIFEOS_READ_KEY` speichern.
4. `infrastructure/scripts/server.sh connect-analysis` starten und den Link in Paperclip innerhalb von zehn Minuten bestätigen. Der Testlauf kostet etwas Guthaben.

Schlägt etwas fehl, wird der Agent pausiert und seine Schlüssel werden gelöscht. Nach einem Wechsel der Modellschlüssel Schritt 4 wiederholen.

Ausschalten: den Agenten in Paperclip pausieren und in LifeOS trennen.
