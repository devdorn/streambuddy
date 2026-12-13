# Streambuddy

Ein Katalog für **Netflix, Disney+, Prime Video und Apple TV**: jeder Film und jede Serie genau einmal, egal auf wie vielen Diensten er läuft, mit einheitlichen Infos, IMDb- und Rotten-Tomatoes-Sternen, deinen Markierungen und Ausblende-Regeln. Geschaut wird weiterhin im Portal: Ein Klick auf den Dienst öffnet den Titel direkt dort.

- **Keine Accounts, keine API-Keys.** Die Daten kommen von JustWatch (Katalog, direkte Links, IMDb- und RT-Werte) und aus dem öffentlichen IMDb-Datensatz.
- **Läuft auf dem Mac Mini** in Docker (Web-App, nächtlicher Sync, PostgreSQL, tägliches Backup), erreichbar über Tailscale.
- **PWA**: Auf iPhone und iPad über *Share → Add to Home Screen* wie eine App nutzbar.

> **Wichtig:** JustWatch bietet keine offizielle kostenlose API. Streambuddy nutzt dieselbe Schnittstelle wie justwatch.com, nur für private Zwecke und mit Pausen zwischen den Abfragen. Ändert JustWatch etwas, schlägt der Sync fehl (sichtbar unter *Settings → Sync*). Deine Favoriten, Ausblendungen und Regeln liegen in deiner eigenen Datenbank und bleiben davon unberührt.

## Funktionen

| | |
|---|---|
| Suche | Titel (Original, Englisch, Deutsch), Regie und Cast |
| Filter | Dienst, Film/Serie, Genre, Jahr, FSK-Altersfreigabe (Mehrfachauswahl, auch „Unknown“), Mindestbewertung IMDb / RT |
| Sortierung | **Best rated** (Standard: IMDb nach Stimmenzahl gewichtet; Rotten Tomatoes zählt mit 25 % nur bei viel gesehenen Titeln ab 20.000 IMDb-Stimmen), Trending now (aktuelle Beliebtheit laut TMDB), IMDb, Rotten Tomatoes, neueste zuerst, zuletzt hinzugekommen, A–Z |
| Markierungen | Favorite, Watchlist, Watched, Hide (ausblenden) |
| Hide-Regeln | ganze Genres, Genre-Kombinationen (z. B. Animation + Kids & Family), Genre aus bestimmten Ländern (z. B. Animation aus JP, KR, CN, TW, HK = Anime), Personen, Stichworte, Mindestbewertung IMDb bzw. RT (Favoriten und Watchlist bleiben immer sichtbar) |
| Pro Titel | Poster, FSK-Badge, Originaltitel, englische Beschreibung, Jahr, Laufzeit bzw. Staffeln, Genres, Regie, 3 Hauptdarsteller, IMDb- und RT-Sterne (5 Sterne, halbe Schritte, plus Rohwert) |

## Installation auf dem Mac Mini

**Voraussetzungen:** Docker ([OrbStack](https://orbstack.dev) ist auf Apple Silicon schlank und startet mit dem Mac, alternativ Docker Desktop mit *Start Docker Desktop when you sign in*), `git`, Tailscale.

```bash
git clone git@github.com:devdorn/streambuddy.git ~/Code/streambuddy
cd ~/Code/streambuddy
cp .env.example .env
sed -i '' "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 24)/" .env
docker compose up -d --build
```

Die Datenbank liegt danach in `~/Code/streambuddy/data/postgres`. Die `sed`-Zeile setzt ein zufälliges Datenbank-Passwort in der `.env`. Die Befehlsblöcke enthalten bewusst keine `#`-Kommentare, weil zsh sie beim Einfügen nicht als Kommentar erkennt.

Beim ersten Start lädt der Worker sofort den kompletten Katalog. Das dauert etwa 10 Minuten. Den Fortschritt siehst du mit `docker compose logs -f worker`.

**Aufrufen:** `http://<name-des-mac-mini>:3000` von jedem Gerät in deinem Tailnet.

### Optional: HTTPS über Tailscale (empfohlen für die PWA)

```bash
tailscale serve --bg 3000
```

Danach ist Streambuddy unter `https://<mac-mini>.<dein-tailnet>.ts.net` erreichbar. Diese Adresse öffnest du auf dem iPhone/iPad und legst sie mit *Share → Add to Home Screen* ab.

Damit der Port nur noch im Tailnet und nicht mehr im Heimnetz erreichbar ist, trägst du in der `.env` `BIND_ADDRESS=127.0.0.1` ein (nur zusammen mit `tailscale serve`) oder die Tailscale-IP des Mac Mini (`100.x.y.z`). Danach `docker compose up -d`.

## Betrieb

| Aufgabe | Befehl |
|---|---|
| Status | `docker compose ps` |
| Logs | `docker compose logs -f worker` bzw. `web` |
| Sync sofort starten | Web-App → *Settings → Sync now*, oder `docker compose exec worker node dist/sync-cli.cjs` |
| Nur einen Schritt ausführen (`catalog`, `enrich`, `countries`, `imdb`) | `docker compose exec worker node dist/sync-cli.cjs countries` |
| Schnelltest-Sync (je Dienst ca. 2.000 Titel, löscht nichts) | `docker compose exec worker node dist/sync-cli.cjs --quick` |
| Sync-Uhrzeit ändern | `SYNC_TIME=04:30` in `.env`, dann `docker compose up -d` |
| Update auf neueste Version | `./scripts/update.sh` |
| Automatische Updates | `crontab -e` → `15 4 * * * cd ~/Code/streambuddy && ./scripts/update.sh >> update.log 2>&1` |
| Stoppen | `docker compose down` (Daten bleiben erhalten) |

### Wo die Daten liegen

| Ordner | Inhalt |
|---|---|
| `data/postgres/` | Die Datenbankdateien als normaler Ordner im Projekt. Kein Docker-Befehl löscht sie, auch nicht `docker compose down -v`. |
| `backups/` | Täglicher, konsistenter Export (`streambuddy-YYYY-MM-DD.sql.gz`), 14 Tage aufbewahrt. |

Beide Pfade lassen sich in der `.env` ändern (`DATA_DIR`, `BACKUP_DIR`). Beide stehen nicht in Git.

Für Time Machine zählen die Dateien in `backups/`. Die Dateien in `data/postgres/` ändern sich, während die Datenbank läuft, und sind als Kopie nicht zuverlässig. Wer Platz sparen will, nimmt sie aus Time Machine heraus:

```bash
tmutil addexclusion ~/Code/streambuddy/data
```

### Backup und Restore

| Aufgabe | Befehl |
|---|---|
| Sofort sichern | `./scripts/backup-now.sh` |
| Wiederherstellen (in eine leere Datenbank) | `./scripts/restore.sh backups/streambuddy-2026-12-13.sql.gz` |

Ist die Datenbank nicht leer, bricht `restore.sh` ab und zeigt, wie man den aktuellen Stand beiseitelegt (`data/postgres` → `data/postgres.old`).

Wirklich wertvoll sind nur deine eigenen Daten (`user_title_state`, `hide_rules`). Der Katalog wird bei jedem Sync neu aufgebaut.

## Wie der Sync funktioniert

1. **Katalog:** Pro Dienst und Typ (Film/Serie) werden alle Abo-Titel für Deutschland abgefragt. JustWatch liefert pro Abfrage höchstens 1.999 Titel, deshalb teilt Streambuddy große Kataloge automatisch nach Erscheinungsjahren und, wenn nötig, nach Genres auf. Jeder Titel wird über seine JustWatch-ID genau einmal gespeichert, die Dienste hängen daran.
2. **Abgelaufene Angebote:** Was bei einem vollständig gelesenen Dienst nicht mehr auftaucht, verschwindet aus dem Katalog. Deine Markierungen bleiben gespeichert und gelten wieder, sobald der Titel zurückkommt.
3. **Anreicherung (optional):** Originaltitel, Regie und Hauptdarsteller werden in Paketen zu je 25 Titeln nachgeladen, nur für neue Titel. Lehnt JustWatch diese Felder ab, wird der Schritt übersprungen und alles andere läuft weiter (`JUSTWATCH_ENRICH=off` schaltet ihn ganz ab).
4. **Produktionsländer (optional):** werden in Paketen zu je 50 Titeln nachgeladen, nur für neue Titel, und dienen der Regel „Genre aus bestimmten Ländern“. Lehnt JustWatch das Feld ab, wird nur dieser Schritt übersprungen (`JUSTWATCH_COUNTRIES=off` schaltet ihn ab).
5. **IMDb-Datensatz:** `title.ratings.tsv.gz` von datasets.imdbws.com aktualisiert die IMDb-Werte (`IMDB_DATASET=off` schaltet das ab).

## Entwicklung

```bash
npm install
DATABASE_URL=pglite://./.data/pglite npm run seed
DATABASE_URL=pglite://./.data/pglite npm run dev
npm test
npm run typecheck
```

**Aufbau:** Next.js 16 (App Router, Server Actions), TypeScript, Tailwind CSS 4, Drizzle ORM, PostgreSQL 17 (lokal alternativ PGlite).

```
src/app/                Seiten: Katalog (/), Titel (/title/[id]), Settings, /go/[id]/[provider] (Weiterleitung ins Portal)
src/components/         Karten, Sterne, Filter, Markierungs-Buttons
src/lib/catalog.ts      Abfragen, Filter, Hide-Regeln (SQL)
src/lib/sync/           JustWatch-Client, IMDb-Datensatz, Sync-Ablauf
src/lib/db/             Schema + Migrationen (drizzle/)
src/worker.ts           Zeitplan + „Sync now“-Anfragen
test/                   Tests inkl. simuliertem JustWatch-Endpunkt
```

Das Datenmodell ist bereits für mehrere Profile vorbereitet (`profiles`, `profile_id`). Phase 1 nutzt nur Profil 1.

## Datenquellen

Verfügbarkeit, Links und Bewertungen stammen von [JustWatch](https://www.justwatch.com), IMDb-Bewertungen aus den [IMDb Non-Commercial Datasets](https://developer.imdb.com/non-commercial-datasets/) (nur für private, nicht-kommerzielle Nutzung). Streambuddy ist ein privates Tool und nicht für Veröffentlichung oder Weitergabe gedacht.
