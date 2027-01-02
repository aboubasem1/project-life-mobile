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

`infrastructure/scripts/server.sh connect-analysis` starten und den Link in Paperclip innerhalb von zehn Minuten bestätigen. Der Testlauf kostet etwas Guthaben.

Die Analyse verwendet einen eigenen CLI-Guard: Antworten über 1800 UTF-16-Zeichen oder ungültige Quiet-Ausgaben werden vor der Paperclip-Übergabe als Fehler abgewiesen, nicht abgeschnitten. Bei einem Fehler den Auftrag enger fassen; es gibt keinen automatischen kostenpflichtigen Wiederholungsversuch. Nach Änderungen am Guard erneut verbinden.

Der Server erzeugt dabei den LifeOS-Zugang „Hermes Analyse“ ohne Vorschlagen und ohne private Einträge. Der Schlüssel verlässt den Server nicht, LifeOS speichert nur die Prüfsumme. Den Zugang danach nicht erweitern: Mehr Rechte in LifeOS gelten sofort auch für diesen Agenten.

Schlägt etwas fehl, wird der Agent pausiert und sein Zugang gelöscht. Nach einem Wechsel der Modellschlüssel die Einrichtung wiederholen.

Ausschalten: den Agenten in Paperclip pausieren und in LifeOS trennen.
