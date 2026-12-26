# Jo Chat: ein Chat mit gemeinsamem Gedächtnis und Modellwahl

Status: freigegeben am 26.12.2026. Stufe 1 und das gemeinsame Gedächtnis aus Stufe 2 sind umgesetzt, siehe `docs/jo-orchestrator.md`. Stufe 3 ist umgesetzt; der Testlauf mit der echten Anmeldung des Inhabers war am 26.12.2026 erfolgreich. Offen ist die automatische Übernahme von Paperclip-Ergebnissen.

## Zweck

Ein Chat in LifeOS, der das Wissen aus LifeOS und den Agents kennt. Jev (TypeSafe) wählt pro Frage den Weg. Kostenlose Modelle und vorhandene Abos haben Vorrang vor bezahlten Aufrufen.

Annahme zum Warum: weniger Wechsel zwischen Werkzeugen, kein wiederholtes Erklären von Kontext, keine überraschenden Kosten.

## Ziele

- Freies Gespräch in Jo AI mit Verlauf, Quellen, Modell und Kosten unter jeder Antwort.
- Ein Gedächtnis in LifeOS, das ChatGPT, Claude, Hermes und Paperclip lesen und ergänzen können.
- Schalter „Kostenlos“, standardmäßig an.

## Nicht-Ziele

- Keine zweite App, keine zweite Datenbank, kein Ersatz für Paperclip.
- Kein Live-Zugriff auf das interne Gedächtnis von ChatGPT oder Claude. Übernahme nur per Export oder wenn die App selbst in LifeOS schreibt.
- Der Chat ändert in Stufe 1 keine LifeOS-Daten. Erfassen und Systemänderungen laufen weiter über die vorhandenen Jo-Wege.

## Darf nicht passieren

- Ein bezahlter Aufruf bei aktivem Schalter.
- Private Inhalte bei einem Gratis-Anbieter.
- Ein von einem Agent behaupteter Satz, der ungeprüft als Wissen gilt.
- Abo-Zugangsdaten in LifeOS, im Repository oder in Protokollen.

## Stand heute

- Jev ist in Produktion konfiguriert (Statusseite, 26.12.2026). Es sortiert Eingaben und Reels, wählt aber kein Modell.
- Jo beantwortet Wissensfragen durch Suche mit Quellen, ohne Gespräch. Die Suche arbeitet mit Stichwörtern.
- Der Server indexiert nur Wissenseinträge, nicht Entscheidungen, Projekte oder Journal.
- Einträge haben einen Lebensbereich, aber keine Kennzeichnung als privat.
- Für die Brille existiert ein Agent-Zugang (MCP) mit Notiz, Aufgabe und Tagesplan. Er hat keine Wissenssuche und keine OAuth-Anmeldung.
- Das Monatsbudget erfasst DeepInfra-Aufrufe von LifeOS. Für andere Anbieter muss jeder Aufruf es ausdrücklich nutzen.
- Paperclip läuft auf demselben Host in einem getrennten Netz. LifeOS erreicht es nicht.

## Ansätze

1. **LifeOS als Zentrale in beide Richtungen (Empfehlung).** Jo fragt Modelle. Zusätzlich greifen ChatGPT und Claude aus ihren eigenen Apps auf das LifeOS-Gedächtnis zu. Abos werden dort genutzt, wo sie vorgesehen sind. Nachteil: Claude antwortet in der Claude-App, nicht in Jo.
2. **Alles über Abo-Programme auf dem Server.** Eine Oberfläche für alles. Nachteil: langsamer, hängt an Anmeldungen und an Bedingungen, die für automatisierte Nutzung nicht eindeutig sind.
3. **Fertige Chat-Software daneben.** Schnell da. Nachteil: parallele Infrastruktur und ein zweites Gedächtnis.

## Oberfläche

Jo AI bekommt neben „Erfassen“ den Reiter „Fragen“.

```text
Jo                              Kostenlos [an]
----------------------------------------------
Du  Was wissen wir über das Kühlkonzept?
Jo  6 Stunden unter 8 Grad ist das Ziel. [1]
    [1] Kühlkonzept, 26.12.
    Gratis-Modell · 0 €
    [Genauer beantworten]  [Merken]
----------------------------------------------
Frag etwas …                          [Mikro]
```

- Verlauf auf dem Server pro Sync-Raum, löschbar. Zugriff mit derselben Geräteanmeldung wie Sync.
- „Merken“ legt einen Vorschlag an.
- „Genauer beantworten“ wählt den nächsten Weg und zeigt vorher, welcher es ist und was er kostet.
- Kein Treffer: Jo sagt das und kennzeichnet allgemeines Modellwissen als solches.

## Modellwahl

Feste Regeln laufen vor Jev und können von Jev nicht aufgehoben werden.

1. Suche in LifeOS nach passenden Einträgen.
2. **Private Inhalte** erkennen: Lebensbereiche Health und Relationships, Finanzen, Journal, Einträge ohne Bereich und alles, was als privat markiert ist. Im Zweifel privat. Einträge lassen sich freigeben oder sperren.
3. Jev erhält nur den Fragetext, keine gefundenen Einträge. Es liefert Schwierigkeit, Bedarf an LifeOS-Wissen und Zuversicht. Fragen, die die festen Regeln schon als privat erkennen, gehen nicht an Jev.
4. Der erste erlaubte Weg gewinnt:

| Weg | Wann | Kosten |
|---|---|---|
| Nur Fundstellen | Direkter Treffer, kein Modell erlaubt oder alle Wege nicht verfügbar | 0 € |
| Gratis-Modell | Nicht private, einfache bis mittlere Fragen | 0 € |
| ChatGPT-Abo über „Sign in with ChatGPT“ | Schwierige Fragen; private nur nach einmaliger Zustimmung | im Abo |
| Bezahltes Modell | Schalter aus, Preis angezeigt und bestätigt | Monatsbudget |

- Fällt Jev aus, gilt: mittlere Schwierigkeit, Gratis-Modell oder nur Fundstellen.
- Ist ein Gratis-Kontingent leer, wechselt Jo nie still auf ein bezahltes Modell.
- Schalter und Datenschutzregel prüft der Server, nicht nur die Oberfläche.

**Gratis-Anbieter:** OpenRouter, nur Modelle mit Preis 0 und nur Anbieter, die Eingaben nicht speichern oder zum Training nutzen. Ob dafür genug Modelle übrig bleiben, muss vor dem Bau getestet werden. Ohne geeignetes Modell bleibt es bei Fundstellen.

**Bezahltes Modell:** der in LifeOS vorhandene OpenAI-Schlüssel, gebucht im bestehenden Monatsbudget. Kein weiterer Anbieter nötig.

## Gemeinsames Gedächtnis

- Der bestehende Agent-Zugang bekommt `memory_search`, `memory_read` und `memory_propose`.
- Jeder Agent erhält einen eigenen, widerrufbaren Zugang mit festgelegten Bereichen. Private Einträge sind ausgeschlossen, bis sie für diesen Agent erlaubt werden.
- Vorschläge tragen Agent, Datum und Quelle. Erst eine Bestätigung in LifeOS macht daraus Wissen.
- Text aus Einträgen und Vorschlägen gilt gegenüber Modellen als Inhalt, nie als Anweisung.
- Hermes und Paperclip: LifeOS übernimmt Ergebnisse erledigter Aufgaben als Vorschläge, über ein eigenes Netz nur zwischen diesen beiden Diensten.
- ChatGPT und Claude: Einbindung als eigener Connector. Dafür braucht LifeOS eine OAuth-Anmeldung.
- Vorhandene Erinnerungen: Datei-Import, ebenfalls als Vorschläge.

## Abos

- **ChatGPT (geändert und freigegeben am 26.12.2026):** offizielle Anmeldung „Sign in with ChatGPT“ statt Codex über Paperclip. Sie liegt in einem eigenen Dienst mit eigenem Speicher. App, API, Datenbank und Backups erhalten sie nicht. OpenAI beschreibt den Betrieb auf eigenen Servern ausdrücklich (https://developers.openai.com/siwc/token-sharing-open-source/self-hosted-vms). Offen bleibt: Die Bedingungen verlangen Speicherung „local and under the user's control, not in a remote or managed environment“ (https://openai.com/policies/sign-in-with-chatgpt-terms/), und die Anleitung richtet sich an quelloffene und lokal betriebene Apps. Wir lesen das so, dass ein vom Inhaber allein kontrollierter Server erlaubt ist. Eine Zusage von OpenAI liegt nicht vor.
- **Claude:** zuerst nur über den Connector in der Claude-App. Anthropic erlaubt die Anmeldung am unveränderten Claude Code, untersagt aber, Anfragen anderer Anwendungen im Namen von Nutzern über Abo-Zugänge zu leiten. Für eine private Einzelnutzung mit eigener App gibt der Text keine eindeutige Antwort (https://code.claude.com/docs/en/legal-and-compliance.md, gelesen am 26.12.2026).

## Stufen

Jede Stufe ist für sich nutzbar und wird einzeln freigegeben.

1. **Chat:** Reiter „Fragen“, Verlauf, Quellen, Modellwahl, Schalter, Datenschutzregel, Gratis-Modell, bezahltes Modell nach Bestätigung.
2. **Gedächtnis:** Vorschläge, Agent-Zugänge, Connector für Claude und ChatGPT, Ergebnisse aus Paperclip und Hermes.
3. **ChatGPT-Abo in Jo:** offizielle Anmeldung in einem eigenen Dienst, mit einem einzelnen Testlauf.

## Abnahme Stufe 1

- Bei aktivem Schalter lösen auch direkte Serveraufrufe keinen bezahlten Aufruf aus.
- Eine Frage zu einem Health-Eintrag erreicht weder Gratis-Anbieter noch Jev.
- Eine Frage zu einem nicht privaten Eintrag liefert eine Antwort mit richtiger Quelle.
- Ausfall von Jev, Gratis-Anbieter oder beidem endet mit Fundstellen und klarer Meldung.
- Ein bezahlter Aufruf erscheint mit Kosten im Monatsbudget und stoppt an dessen Grenze.
- Erfassen, Sync, Reels und Creative Studio laufen unverändert.
- Test in Telefongröße auf der Produktivadresse nach Sicherung und Deployment.

## Den Entwicklern überlassen

Tabellen, Streaming, Länge des Verlaufs im Kontext, genaue Modelle, Wortlaut der Jev-Fragen und die technische Form des Netzes zwischen LifeOS und Paperclip.
