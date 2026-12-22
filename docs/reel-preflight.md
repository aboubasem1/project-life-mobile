# LifeOS vor dem Reel-Import prüfen

Im Projektverzeichnis mit Node 22 oder neuer ausführen. Keine Zusatzpakete oder Zugangsdaten erforderlich.

```sh
node infrastructure/scripts/reel-preflight.mjs --health
node infrastructure/scripts/reel-preflight.mjs --dir "$HOME/Movies/Reels" --health
node --test infrastructure/scripts/reel-preflight.test.mjs
```

Den Beispielpfad durch den lokalen Exportordner ersetzen. Ohne --health läuft die Prüfung lokal. Cloud-Platzhalter können beim Lesen Downloads auslösen. --health fragt einmal den öffentlichen OVH-Status ab. Dateinamen, Inhalte und Prüfsummen bleiben lokal. Das Werkzeug ändert keine Dateien und startet keine Jobs.

## Auswertung

- fresh zählt unterschiedliche, im lokalen Importprotokoll unbekannte Dateien. freshBytes ist ihre Gesamtgröße in Bytes. minimumNewBatchesAt25 ist eine Untergrenze bei 25 neuen Dateien pro Lauf.
- duplicates zählt weitere bytegleiche Kopien unter den stabilen Dateien. Andere Schnitte und neu komprimierte Videos können abweichen. Die Prüfung validiert weder Codec noch Inhalt.
- completed und pending beziehen sich auf das Protokoll des bestehenden Batch-Importers im selben Ordner. Bei ledgerPresent=false fehlt dieses Protokoll. Das Ergebnis kennt keine früheren iPhone-Uploads oder anderen Ordner. Nur mit dem passenden LifeOS-Raum weiterarbeiten.
- unstable nach mindestens drei Minuten erneut prüfen. empty, oversized (über 512 MiB) und unreadable lokal prüfen. Keine Dateien automatisch löschen.
- Serverstatus ok bestätigt die gemeldete Konfiguration. Ein echter Test der Anbieter und der gesamten Verarbeitung steht separat an. JEV ist optional.
- Exit 0 bedeutet abgeschlossene Prüfung, 1 Abbruch, 2 eingeschränkter Serverstatus oder Lesefehler. Auch bei 0 die einzelnen Zähler prüfen.

## Pilot

Bei gesundem Server zuerst ein unkritisches Testvideo in Knowledge → Reels hochladen. Uploadbeleg, Transkript, Quellenstatus und Entwurf prüfen. Erst nach erfolgreichem Test größere Gruppen einplanen. Dieses Werkzeug ist ein separater Bericht. Es verändert die Auswahl des Batch-Importers nicht.
