# LifeOS-Sicherungen lokal in Obsidian ablegen

Das Werkzeug kopiert ausgewählte Markdown-Sicherungen aus LifeOS einmalig in einen bestehenden Ordner. Es durchsucht keine Verzeichnisse und richtet keine Freigaben für Agenten ein.

1. In der Wissensbibliothek unter „Memory · Obsidian & Wiederherstellung“ einen Eintrag wählen und „Markdown sichern“ drücken.
2. Einen privaten Zielordner im lokalen Obsidian-Vault anlegen. Die Dateien enthalten Klartext. Vorher prüfen, ob der Ordner über einen anderen Dienst synchronisiert oder veröffentlicht wird. Den Ordner außerhalb des Git-Repositories halten.
3. Im Projektverzeichnis mit Node.js 22.18 oder neuer unter macOS oder Linux zunächst die Vorschau ausführen. Im Beispiel liegt der Vault unter Dokumente und die Sicherung wurde in Notiz.md umbenannt.

```sh
node tools/memory-obsidian.mjs "$HOME/Documents/Obsidian/LifeOS" "$HOME/Downloads/Notiz.md"
```

4. Bei passender Vorschau denselben Aufruf mit `--apply` ausführen.

```sh
node tools/memory-obsidian.mjs --apply "$HOME/Documents/Obsidian/LifeOS" "$HOME/Downloads/Notiz.md"
```

Bis zu zehn eigene Dateien einzeln angeben. Keine Platzhalter verwenden. Das Werkzeug prüft alle Eingabedateien, bevor es schreibt. Eine gültige Prüfsumme bestätigt die Konsistenz der Datei, nicht die Herkunft. Die Vorschau überprüft keine Schreibrechte.

Pro Version entsteht ein eigener Dateiname. Belegte Namen werden übersprungen, ohne den Inhalt zu prüfen. Bei einem Schreibfehler können zuvor gespeicherte Dateien im Ziel bleiben. Der Zielordner muss Hardlinks unterstützen.

Für die Wiederherstellung die unveränderte Markdown-Datei in LifeOS über „Eigene Sicherung prüfen“ auswählen. Bearbeitungen in einer separaten Obsidian-Notiz vornehmen. Die Sicherung enthält keine Anhänge. Es gibt keinen automatischen Rückimport.

Für den Rückweg das Werkzeug einfach nicht mehr aufrufen. Das Original bleibt am bisherigen Speicherort.
