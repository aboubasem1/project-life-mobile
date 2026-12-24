# PDF und Bilder für LifeOS vorbereiten

Python 3.10+ auf einem lokalen Rechner verwenden. Für Text-PDFs wird pdftotext aus Poppler benötigt. Für Fotos und Screenshots Tesseract mit deutschem Sprachpaket installieren. Optional lässt sich in einer eigenen Python-Umgebung Docling für komplexe PDFs verwenden. Docling kann beim ersten Start Modelle herunterladen.

```sh
python3 tools/document_import.py Rechnung.pdf
python3 tools/document_import.py Foto.png --lang deu
python3 tools/document_import.py Scan.pdf --engine docling
python3 tools/test_document_import.py
```

Der Befehl erzeugt eine eigene Markdown-Datei im aktuellen Verzeichnis. Mit --out ein anderes bestehendes Zielverzeichnis wählen. Die Datei enthält Klartext. Privaten Ordner außerhalb öffentlicher und automatisch synchronisierter Verzeichnisse wählen. Die Datei in LifeOS unter Erfassen → Text importieren auswählen, mit dem Original vergleichen und in der Inbox speichern. Nach dem Speichern kann die normale LifeOS-Synchronisation greifen.

Bis 25 MiB Eingabe und 30.000 Zeichen Ausgabe. Für Docling gilt zusätzlich ein Limit von 50 Seiten. Text-PDFs mit leeren Seiten werden vorsorglich abgewiesen. Mischseiten mit Bildern können trotz erkannter Textschicht unvollständig sein. Nur vertrauenswürdige Dokumente lokal verarbeiten. Keine automatische Übermittlung und keine Änderung der Originale.
