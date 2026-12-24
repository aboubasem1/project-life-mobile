# PDF und Bilder für LifeOS vorbereiten

Python 3.10+ auf einem lokalen Rechner verwenden. Für Text-PDFs wird pdftotext aus Poppler benötigt. Für Fotos und Screenshots Tesseract mit deutschem Sprachpaket installieren. Optional lässt sich in einer eigenen Python-Umgebung Docling für komplexe PDFs verwenden. Docling kann beim ersten Start Modelle herunterladen.

```sh
python3 tools/document_import.py Rechnung.pdf
python3 tools/document_import.py Foto.png --lang deu
python3 tools/document_import.py Scan.pdf --engine hybrid --lang deu
python3 tools/document_import.py Scan.pdf --engine docling
python3 tools/test_document_import.py
```

Der Befehl erzeugt eine eigene Markdown-Datei im aktuellen Verzeichnis. Mit --out ein anderes bestehendes Zielverzeichnis wählen. Die Datei enthält Klartext. Privaten Ordner außerhalb öffentlicher und automatisch synchronisierter Verzeichnisse wählen. Die Datei in LifeOS unter Erfassen → Text importieren auswählen, mit dem Original vergleichen und in der Inbox speichern. Nach dem Speichern kann die normale LifeOS-Synchronisation greifen.

Bis 25 MiB Eingabe und 30.000 Zeichen Ausgabe. Für Docling und den Hybridmodus gilt zusätzlich ein Limit von 50 Seiten. Im Standardmodus werden PDFs mit leeren Seiten abgewiesen.

Der Hybridmodus nutzt pdftotext und pdftoppm aus Poppler sowie Tesseract. Er liest Seiten ohne Textschicht einzeln per OCR und kennzeichnet sie mit der Seitenzahl. Bei einer vollständig leeren oder unlesbaren Seite bricht der Import ab. Bei falscher OCR können Beträge und Fristen abweichen. Immer am Original prüfen.

 Mischseiten mit Bildern können trotz erkannter Textschicht unvollständig sein. Nur vertrauenswürdige Dokumente lokal verarbeiten. Keine automatische Übermittlung und keine Änderung der Originale.

## Mehrere Dokumente

```sh
python3 tools/document_import.py --engine docling --out ./ausgabe rechnung.pdf brief.pdf scan.jpg
```

Der Ausgabeordner muss bereits existieren. Pro Aufruf sind bis zu 20 Dateien möglich. Alle verwenden denselben Modus. Docling wird bei einem Stapel einmal initialisiert. Die Verarbeitung läuft nacheinander. Wiederholte Pfade werden nach Auflösung symbolischer Links übersprungen.

Die Standardausgabe enthält je erfolgreicher Datei einen Markdown-Pfad in Eingabereihenfolge. Status und Fehler auf stderr nennen die Position ab 1. Bei einem Fehler bleiben erfolgreiche Ausgaben erhalten und die nächste Datei wird versucht. Exitcode 1 meldet mindestens einen Fehler, auch bei Teilerfolg. Nur fehlgeschlagene Dateien erneut angeben. Jede Ausgabe einzeln in LifeOS prüfen.

## Test

Für den vollständigen Browsertest zusätzlich das englische Tesseract-Sprachpaket installieren. Der Test erzeugt lokal eine zweitseitige Testrechnung, liest die zweite Seite per OCR und prüft den Import im Browser ohne Netzwerkzugriff.

```sh
python3 tools/mobile_document_check.py projectdashboardv1/dist --mixed-pdf
```
