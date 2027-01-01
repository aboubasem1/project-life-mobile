# Geräte-Sync (Life OS)

Nach **einmaligem Koppeln** synchronisieren sich Tage, Settings, Labor, XP,
Kurznotiz, Morning-Gate-Fortschritt und Tagesereignisse automatisch.

## Lokal testen

```bash
cd projectdashboardv1 && npm run dev
```

Der Vite-Dev-Server stellt `/api/sync/*`, `POST /api/hooks`, `GET /api/health` und `POST /api/health/ingest` bereit.

Mit lebender Upstash-DB (`.env.local`) gehen lokale Writes in Redis — derselbe Raum wie Production. Ohne Redis oder wenn Redis tot ist, fällt lokal auf `projectdashboardv1/.data/life-os-sync.json` zurück.

`GET /api/health` macht einen echten Redis-`PING`. `ok: true` + `storage: upstash` heißt: der Store antwortet. `503` heißt: Production hat keinen Store.

## Production (Vercel)

Env-Variablen (lokal in `.env.local`, gitignored):

```text
UPSTASH_REDIS_REST_URL=...
UPSTASH_REDIS_REST_TOKEN=...
```

In Vercel eintragen (nach `vercel login`):

```bash
cd "/Users/eliaspol/Desktop/Project Life"
vercel env add UPSTASH_REDIS_REST_URL production
vercel env add UPSTASH_REDIS_REST_TOKEN production
# ggf. auch preview / development
```

Aktuelle Redis-DB ist geclaimt (Free-Tier, kein 72h-Ablauf). Konsole: [Upstash Console](https://console.upstash.com/).
Alte Agent-DBs von `upstash.com/start-redis` ohne Claim sterben nach 3 Tagen — diese hier nicht mehr.


## Nutzung

1. Gerät A → Einstellungen → **Dieses Gerät als Start koppeln** → 6-stelligen Code notieren  
2. Gerät B → **Mit Code verbinden**  
3. Fertig — Speichern pusht, App-Öffnen / Fokus / jede Minute pullt

## Incoming Webhook

Nach dem Koppeln: Einstellungen → **Webhook**. Kurzbefehle oder andere Tools schreiben direkt in den Sync-Raum. Die App holt die Änderung beim nächsten Pull.

```bash
curl -X POST https://DEINE-DOMAIN/api/hooks \
  -H "Content-Type: application/json" \
  -d '{"roomId":"...","deviceToken":"...","type":"log","proteinGrams":180}'
```

Typen: `log` (Felder), `quick` (Freitext wie `180g protein`), `task` (`title`), `note` (Journal + Kurznotiz). Optional `date` als `YYYY-MM-DD`, sonst heute (Europe/Berlin).

Metrikfelder: `proteinGrams`, `calories`, `fatGrams`, `carbsGrams`,
`fiberGrams`, `waterLiters`, `steps`, `weightKg`, `bodyFatPercent`, `sleepHours`,
`energy` und `habit`. Die Antwort nennt in `message`, was gespeichert wurde. Kommt kein
lesbarer Wert an, antwortet der Endpunkt mit 400 und speichert nichts.
Quick-Text erkennt außerdem Angaben wie `70g Fett`, `250g KH` und
`30g Ballaststoffe`.

Ray-Ban Meta / Meta AI: Diktat an dich selbst (WhatsApp oder Notizen) → iOS-Kurzbefehl POST `type: "note"` mit `text`. Die App holt Journal und Kurznotiz beim nächsten Pull.

```bash
curl -X POST https://DEINE-DOMAIN/api/hooks \
  -H "Content-Type: application/json" \
  -d '{"roomId":"...","deviceToken":"...","type":"note","text":"Idee vom Gehen"}'
```

```bash
curl https://DEINE-DOMAIN/api/health
```

## Apple Health / Fitdays

Waage bleibt in Fitdays. Fitdays schreibt nach Apple Health. Health Auto Export schickt die Samples an Project Life.

```text
Bluetooth-Waage → Fitdays → Apple Health → Health Auto Export → POST /api/health/ingest
```

Auth wie beim Webhook: `roomId` + `deviceToken` (Header oder Body).

```bash
curl -X POST https://DEINE-DOMAIN/api/health/ingest \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer DEIN-DEVICE-TOKEN" \
  -H "X-Life-Os-Room: DEINE-ROOM-ID" \
  -d '{"metric":"weight","value":56.8,"unit":"kg","date":"2026-09-13T07:42:00+02:00","source":"Fitdays"}'
```

Der Endpunkt akzeptiert außerdem das native Health-Auto-Export-JSON (`data.metrics`) und gruppiert Gewicht, Körperfett, Lean Mass, Muskelmasse, Knochenmasse, Körperwasser und BMI zu einem `BodyMeasurement`. Derselbe Eingang summiert die Schritte eines Tages und schreibt sie auf den Tageseintrag. Mehrere Exporte am selben Tag werden nicht addiert, der höchste Tageswert gilt. Darum für Schritte immer den ganzen Tag exportieren, nicht nur neue Werte. Deduplizierung läuft über Sample-IDs. Das Heute-Widget zeigt den neuesten gültigen Messpunkt des Tages.

## Tagesereignisse

Änderungen aus UI, Quick Add, Fokus, Morning Gate, Webhook und Health werden
zusätzlich als append-only Ereignisse mit Quelle und Zeitstempel gespeichert.
Die bestehenden Tageseinträge bleiben die aktuelle, rückwärtskompatible Ansicht.
Ereignisse werden per ID zusammengeführt und auf die neuesten 2.500 begrenzt.

Unter **Heute** zeigt „Heute gelaufen“ die letzten Ereignisse. Undo stellt den
vorherigen Feldwert wieder her und schreibt dazu ein neues Ereignis
(`undoOf`) — es wird nichts gelöscht. Ritualschritte bekommen ein
`reopened`-Ereignis. Beim Sync gewinnen die jeweils neuesten Event-Felder
pro Tag, damit Undo geräteübergreifend greift.

Unter **Heute → Tagesabschluss** siehst du Vollständigkeit, Sync-Status und
kannst den Tag bewusst schließen oder für Korrekturen wieder öffnen.
