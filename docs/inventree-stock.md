# Werkstatt · Freien Bestand berücksichtigen

Unter Marktradar → Einkauf ein Angebot anlegen. Den Gesamtbedarf und den freien Bestand in derselben angezeigten Einheit eingeben. Ein leeres Bestandsfeld zählt als null.

Alternativ die JSON-Antwort eines einzelnen InvenTree-Teils aus der eigenen Instanz als lokale Datei auswählen. Für die Vorschau benötigt LifeOS mindestens diese Felder.

```json
{"pk":42,"name":"Resin","units":"kg","unallocated_stock":0.5}
```

Der Produktname muss bis auf Randabstände und Großschreibung übereinstimmen. Unterstützt sind g/kg, ml/l, Stück und Blatt. Vorlagen und ausgewiesene Variantenbestände größer null werden ausgeschlossen. Den Bestand nur übernehmen, wenn Teilnummer, Einheit und Aktualität stimmen. Bei einem Bedarf von 1.000 g bleiben im Beispiel 500 g zu beschaffen.

Die Datei darf maximal 512 KiB groß sein. LifeOS liest nur lokal und verwendet den Wert erst nach Bestätigung. Beim Schließen der Werkstatt endet die Berechnung. Es gibt keine automatische Aktualisierung, Reservierung, Bestellung oder Änderung in InvenTree. Ein Gesamtbestand ohne unallocated_stock reicht nicht aus.
