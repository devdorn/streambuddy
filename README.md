# Streambuddy

One catalog for **Netflix, Disney+, Prime Video and Apple TV**: every movie and series exactly once, no matter how many of your services carry it, with the same information for each title, IMDb and Rotten Tomatoes stars, your own marks and hide rules. You still watch in the services' own apps: one click on a service opens the title right there.

- **No accounts, no API keys.** Availability, direct links and scores come from JustWatch; IMDb ratings from IMDb's public dataset.
- **Self-hosted with Docker** (web app, nightly sync, PostgreSQL, daily backup) on any always-on machine: a home server, a NAS, a Mac mini.
- **Installable as an app (PWA)** on iPhone, iPad and Android via *Add to Home Screen*.
- **Works for your country**: `COUNTRY=DE` (default), `AT`, `US`, `GB`, `FR`, … selects the catalog, the local title and the age rating system.

![Streambuddy on desktop and phone: one catalog across Netflix, Disney+, Prime Video and Apple TV, with age rating, IMDb and Rotten Tomatoes stars, filters and marks](docs/hero.jpg)

> **Please read [Disclaimer](#disclaimer) first.** Streambuddy uses JustWatch's unofficial web endpoint. It is meant for personal use on your own machine, not as a public service.

## Features

| | |
|---|---|
| One entry per title | A movie on Netflix and Prime shows up once, with both services |
| Search | Original, English and local title, director and cast |
| Filters | Service, movie/series, genre, year, age rating (multi-select, incl. "Unknown"), minimum IMDb / Rotten Tomatoes |
| Sorting | **Best rated** (default, see below), Trending now, IMDb, Rotten Tomatoes, newest, recently added, A–Z |
| Marks | Favorite, Watchlist, Watched, Hide |
| Hide rules | Genres, genre combinations (e.g. Animation + Kids & Family), a genre from certain countries (e.g. Animation from JP, KR, CN, TW, HK), people, keywords, minimum IMDb or RT. Favorites and watchlist titles always stay visible. |
| Per title | Poster, age rating badge, original title, English description, year, runtime or seasons, genres, director, top cast, production country, IMDb and RT as 5 stars (half steps) plus the raw value |

<p align="center">
  <img src="docs/detail.jpg" alt="Title page with ratings, a button that opens the title on Disney+, marks, description, country, creator and cast" width="74%">
  &nbsp;
  <img src="docs/phone.jpg" alt="Movie catalog on a phone" width="22%">
</p>

**Best rated** ranks by IMDb, weighted by the number of votes (a Bayesian average like IMDb's Top 250), so a 9.5 with 40 votes doesn't beat an 8.7 with 400,000. Rotten Tomatoes' Tomatometer is the share of positive reviews and its review count isn't available, so a niche title with six friendly reviews shows 100 %. It therefore only counts (25 %) for widely seen titles with at least 20,000 IMDb votes.

## Install

**You need** Docker with Compose v2 and `git`. On a Mac that's [Docker Desktop](https://www.docker.com/products/docker-desktop/) or [OrbStack](https://orbstack.dev); on Linux, Docker Engine.

```bash
git clone https://github.com/devdorn/streambuddy.git
cd streambuddy
cp .env.example .env
sed -i.bak "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 24)/" .env && rm .env.bak
docker compose up -d --build
```

The `sed` line puts a random database password into `.env`. Change `COUNTRY` there if you're not in Germany.

On first start the worker loads the full catalog right away, which takes about 10 minutes. Follow it with `docker compose logs -f worker`.

Open `http://<your-machine>:3000`.

### Reach it from your phone

The app has no login, so keep it inside your own network. A simple way to use it on the go is [Tailscale](https://tailscale.com): install it on the server and your devices, then open `http://<server-name>:3000`. For HTTPS, which iOS needs for a proper home-screen app:

```bash
tailscale serve --bg 3000
```

That serves Streambuddy at `https://<server-name>.<your-tailnet>.ts.net`. Open it in Safari and choose *Share → Add to Home Screen*. To stop the port being reachable on your local network as well, set `BIND_ADDRESS=127.0.0.1` in `.env` and run `docker compose up -d`.

**Mac as the server:** Docker Desktop and OrbStack only start after a user signs in. Turn on *Start … when you sign in* and, if the Mac runs without a screen, automatic login in macOS (not available with FileVault), so Streambuddy comes back after a power cut.

## Operating it

| Task | Command |
|---|---|
| Status | `docker compose ps` |
| Logs | `docker compose logs -f worker` (or `web`) |
| Sync now | In the app: *Settings → Sync now*, or `docker compose exec worker node dist/sync-cli.cjs` |
| Run one step (`catalog`, `enrich`, `countries`, `imdb`) | `docker compose exec worker node dist/sync-cli.cjs countries` |
| Quick test sync (about 2,000 titles per service, removes nothing) | `docker compose exec worker node dist/sync-cli.cjs --quick` |
| Change the sync time | `SYNC_TIME=04:30` in `.env`, then `docker compose up -d` |
| Update to the latest version | `./scripts/update.sh` |
| Update automatically | `crontab -e` → `15 4 * * * cd /path/to/streambuddy && ./scripts/update.sh >> update.log 2>&1` |
| Stop | `docker compose down` (your data stays) |

### Where your data lives

| Folder | Contents |
|---|---|
| `data/postgres/` | The database files, as a plain folder in the project. No Docker command deletes it, not even `docker compose down -v`. |
| `backups/` | A consistent dump every day (`streambuddy-YYYY-MM-DD.sql.gz`), kept for 14 days. |

Both paths can be changed in `.env` (`DATA_DIR`, `BACKUP_DIR`) and neither is in Git. Include `backups/` in your machine's backup. The files in `data/postgres/` change while the database runs, so a copy of them isn't reliable; the dumps are.

| Task | Command |
|---|---|
| Back up now | `./scripts/backup-now.sh` |
| Restore into an empty database | `./scripts/restore.sh backups/streambuddy-2026-12-13.sql.gz` |

If the database isn't empty, `restore.sh` stops and explains how to move the current one aside. Only your own data really matters (`user_title_state`, `hide_rules`); the catalog is rebuilt on every sync.

## How the sync works

1. **Catalog:** For each service and type (movie/series), all subscription titles for your country. JustWatch returns at most 1,999 titles per query, so large catalogs are split by release year and, if needed, by genre. Every title is stored once by its JustWatch id, with the services attached.
2. **Expired offers:** Whatever no longer appears in a complete listing of a service leaves the catalog. Your marks stay and apply again if the title comes back.
3. **Enrichment (optional):** Original title, director and top cast, 25 titles per request, only for new titles. If JustWatch rejects these fields the step is skipped and everything else keeps working (`JUSTWATCH_ENRICH=off`).
4. **Production countries (optional):** 50 titles per request, only for new titles, used by "genre from countries" rules (`JUSTWATCH_COUNTRIES=off`).
5. **IMDb dataset:** `title.ratings.tsv.gz` from datasets.imdbws.com refreshes IMDb ratings (`IMDB_DATASET=off`).

A full first sync of four services in Germany is about 23,000 titles and takes roughly 10 minutes; nightly syncs are shorter.

## Configuration

All settings live in `.env`; see [`.env.example`](.env.example) for the full list with comments. The most important ones:

| Variable | Default | Meaning |
|---|---|---|
| `COUNTRY` | `DE` | Catalog country (ISO code) |
| `CONTENT_LANGUAGE` | from country | Language of the local title |
| `TZ` | `Europe/Berlin` | Time zone for the sync and all times shown |
| `SYNC_TIME` | `04:30` | Daily sync, local time |
| `ENABLED_PROVIDERS` | all four | e.g. `netflix,prime` |
| `JUSTWATCH_DELAY_MS` | `250` | Pause between JustWatch requests |

Age ratings: Germany and Austria use the FSK steps (0, 6, 12, 16, 18), the US the MPA and TV ratings (G … NC-17, TV-Y … TV-MA), the UK the BBFC ratings. Other countries use the number in the rating. The filter groups all of them the same way (all ages, 6+, 12+, 16+, 18+), and the badge colors follow the FSK colors by age.

## Development

```bash
npm install
DATABASE_URL=pglite://./.data/pglite npm run seed
DATABASE_URL=pglite://./.data/pglite npm run dev
npm test
npm run typecheck
```

`pglite://` runs an embedded PostgreSQL (PGlite), so no database server is needed for development. The seed adds a few demo titles; the tests run the whole sync against a simulated JustWatch endpoint.

**Stack:** Next.js 16 (App Router, Server Actions), TypeScript, Tailwind CSS 4, Drizzle ORM, PostgreSQL 17.

```
src/app/                pages: catalog (/), title (/title/[id]), settings, /go/[id]/[provider] (redirect to the service)
src/components/         cards, stars, age badge, filters, mark buttons
src/lib/catalog.ts      queries, filters, hide rules (SQL)
src/lib/locale.ts       country, language, age rating systems, search links
src/lib/sync/           JustWatch client, IMDb dataset, sync steps
src/lib/db/             schema; migrations in drizzle/
src/worker.ts           daily schedule and "Sync now" requests
test/                   tests incl. a simulated JustWatch endpoint
```

The data model already supports several profiles (`profiles`, `profile_id`); the app currently uses one.

## Contributing

Bug reports and focused pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md).

## Disclaimer

- Streambuddy is a personal project and is **not affiliated with or endorsed by** JustWatch, IMDb, Rotten Tomatoes, Netflix, Disney, Amazon or Apple. All trademarks belong to their owners.
- **JustWatch** offers no free public API. Streambuddy uses the same GraphQL endpoint as justwatch.com, with a pause between requests. That endpoint is undocumented and can change or be blocked at any time, and its use may not be covered by JustWatch's terms. Run Streambuddy **only for yourself**, don't offer it as a public service, and keep the request delay.
- **IMDb ratings** come from the [IMDb Non-Commercial Datasets](https://developer.imdb.com/non-commercial-datasets/), which may only be used for personal, non-commercial purposes.
- Posters are loaded from JustWatch's image servers when you browse; Streambuddy doesn't store or redistribute them.

## License

[MIT](LICENSE)
