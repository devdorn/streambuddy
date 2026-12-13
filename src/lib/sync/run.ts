import { and, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { getDb, type DB } from "../db";
import { availability, ratings, syncRuns, titles } from "../db/schema";
import { enabledProviders, type ProviderKey } from "../providers";
import {
  JustWatchClient,
  JwError,
  countriesQuery,
  enrichmentQuery,
  mapCountries,
  mapEnrichment,
  resolvePackages,
  type JwObjectType,
  type JwTitle,
} from "./justwatch";
import { downloadImdbRatings } from "./imdb";

const log = (...a: unknown[]) => console.log(`[sync ${new Date().toISOString()}]`, ...a);

export type Phase = "catalog" | "enrich" | "countries" | "imdb";
const ALL_PHASES: Phase[] = ["catalog", "enrich", "countries", "imdb"];

export interface SyncOptions {
  phases?: Phase[];
  jw?: JustWatchClient;
  /** Only for quick tests: stop after the first window per provider/type (no stale removal). */
  quick?: boolean;
  trigger?: string;
  runId?: number;
}

export async function runSync(opts: SyncOptions = {}) {
  const db = await getDb();
  const phases = opts.phases ?? ALL_PHASES;
  const startedAt = new Date();
  let runId = opts.runId;
  if (runId) {
    await db.update(syncRuns).set({ status: "running", startedAt }).where(eq(syncRuns.id, runId));
  } else {
    const [row] = await db
      .insert(syncRuns)
      .values({ status: "running", trigger: opts.trigger ?? "manual", startedAt })
      .returning({ id: syncRuns.id });
    runId = row.id;
  }

  log(`starting sync #${runId} (${opts.trigger ?? "manual"}), phases: ${phases.join(", ")}`);
  const jw = opts.jw ?? new JustWatchClient();
  const stats: Record<string, unknown> = {};
  const errors: string[] = [];

  for (const name of ALL_PHASES) {
    if (!phases.includes(name)) continue;
    const t0 = Date.now();
    try {
      if (name === "catalog") stats.catalog = await syncCatalog(db, jw, startedAt, opts.quick);
      if (name === "enrich") stats.enrich = await syncEnrichment(db, jw);
      if (name === "countries") stats.countries = await syncCountries(db, jw);
      if (name === "imdb") {
        if (process.env.IMDB_DATASET === "off") continue;
        stats.imdb = await syncImdb(db);
      }
      log(`${name} done in ${Math.round((Date.now() - t0) / 1000)}s`, stats[name]);
    } catch (err) {
      const msg = `${name}: ${(err as Error).message}`;
      errors.push(msg);
      log("ERROR", msg);
    }
  }
  stats.justwatchRequests = jw.requests;

  const status = errors.length === 0 ? "success" : stats.catalog ? "partial" : "failed";
  await db
    .update(syncRuns)
    .set({ status, finishedAt: new Date(), stats, error: errors.join("\n") || null })
    .where(eq(syncRuns.id, runId));
  log(`finished: ${status}`);
  return { runId, status, stats, errors };
}

/* ---------------------------------------------------------------- catalog */

export async function syncCatalog(db: DB, jw: JustWatchClient, runStart: Date, quick = false) {
  const defs = enabledProviders();
  let packageList: Awaited<ReturnType<JustWatchClient["packages"]>> = [];
  try {
    packageList = await jw.packages();
  } catch (err) {
    log("package list unavailable, using defaults:", (err as Error).message);
  }
  const packageMap = resolvePackages(defs, packageList);
  log(`country ${jw.country}, JustWatch packages: ${JSON.stringify(Object.fromEntries(packageMap))}`);

  const seen = new Map<string, JwTitle>();
  const completed: ProviderKey[] = [];
  const perProvider: Record<string, number> = {};

  for (const def of defs) {
    const pkgs = [...packageMap].filter(([, k]) => k === def.key).map(([s]) => s);
    let ok = true;
    let count = 0;
    for (const type of ["MOVIE", "SHOW"] as JwObjectType[]) {
      log(`${def.name} ${type}: loading …`);
      try {
        const list = quick
          ? (await jw.window({ packages: pkgs, objectType: type, packageMap })).titles
          : await jw.allTitles(pkgs, type, packageMap, log);
        for (const t of list) {
          // The provider we queried always carries the title, even if its offer list was trimmed.
          if (!(def.key in t.offers)) t.offers[def.key] = null;
          const prev = seen.get(t.jwId);
          if (prev) Object.assign(prev.offers, Object.fromEntries(Object.entries(t.offers).filter(([k]) => !(k in prev.offers))));
          else seen.set(t.jwId, t);
        }
        count += list.length;
        log(`${def.name} ${type}: ${list.length}`);
      } catch (err) {
        ok = false;
        log(`${def.name} ${type} failed:`, (err as Error).message);
        if (err instanceof JwError && /GraphQL/.test(err.message)) throw err; // schema changed: stop early
      }
    }
    perProvider[def.key] = count;
    if (ok && !quick) completed.push(def.key);
    // Nothing at all from the first service → JustWatch is unreachable/blocked; don't hammer it.
    if (!ok && count === 0 && seen.size === 0) throw new Error("JustWatch is not reachable (network error or request blocked)");
  }
  if (seen.size === 0) throw new Error("JustWatch returned no titles – the endpoint may have changed or blocked the request");

  const now = new Date();
  const entries = [...seen.values()];
  for (let i = 0; i < entries.length; i += 400) {
    const chunk = entries.slice(i, i + 400);
    const inserted = await db
      .insert(titles)
      .values(
        chunk.map((t) => ({
          jwId: t.jwId,
          type: t.type,
          tmdbId: t.tmdbId,
          imdbId: t.imdbId,
          jwPath: t.jwPath,
          originalTitle: t.titleEn,
          titleEn: t.titleEn,
          titleLocal: t.titleLocal,
          overviewEn: t.overviewEn,
          year: t.year,
          runtimeMin: t.runtimeMin,
          seasons: t.seasons,
          ageRating: t.age?.min ?? null,
          ageLabel: t.age?.label ?? null,
          genres: t.genres,
          posterPath: t.posterUrl,
          popularity: t.popularity,
          available: true,
          lastSeenAt: now,
        })),
      )
      .onConflictDoUpdate({
        target: titles.jwId,
        set: {
          tmdbId: sql`excluded.tmdb_id`,
          imdbId: sql`coalesce(excluded.imdb_id, ${titles.imdbId})`,
          jwPath: sql`excluded.jw_path`,
          originalTitle: sql`case when ${titles.enrichedAt} is null then excluded.original_title else ${titles.originalTitle} end`,
          titleEn: sql`excluded.title_en`,
          titleLocal: sql`excluded.title_local`,
          overviewEn: sql`coalesce(excluded.overview_en, ${titles.overviewEn})`,
          year: sql`excluded.year`,
          runtimeMin: sql`excluded.runtime_min`,
          seasons: sql`excluded.seasons`,
          ageRating: sql`coalesce(excluded.age_rating, ${titles.ageRating})`,
          ageLabel: sql`coalesce(excluded.age_label, ${titles.ageLabel})`,
          genres: sql`excluded.genres`,
          posterPath: sql`coalesce(excluded.poster_path, ${titles.posterPath})`,
          popularity: sql`excluded.popularity`,
          available: sql`true`,
          lastSeenAt: sql`excluded.last_seen_at`,
        },
      })
      .returning({ id: titles.id, jwId: titles.jwId });
    const idOf = new Map(inserted.map((r) => [r.jwId, r.id]));

    const avail = chunk.flatMap((t) =>
      Object.entries(t.offers).map(([provider, url]) => ({ titleId: idOf.get(t.jwId)!, provider, url: url ?? null, lastSeenAt: now })),
    );
    if (avail.length)
      await db
        .insert(availability)
        .values(avail)
        .onConflictDoUpdate({
          target: [availability.titleId, availability.provider],
          set: { url: sql`coalesce(excluded.url, ${availability.url})`, lastSeenAt: now },
        });

    await db
      .insert(ratings)
      .values(
        chunk.map((t) => ({
          titleId: idOf.get(t.jwId)!,
          imdbRating: t.imdbRating,
          imdbVotes: t.imdbVotes,
          imdbUpdatedAt: t.imdbRating != null ? now : null,
          rtScore: t.rtScore,
          certifiedFresh: t.certifiedFresh,
          updatedAt: now,
        })),
      )
      .onConflictDoUpdate({
        target: ratings.titleId,
        set: {
          imdbRating: sql`coalesce(excluded.imdb_rating, ${ratings.imdbRating})`,
          imdbVotes: sql`coalesce(excluded.imdb_votes, ${ratings.imdbVotes})`,
          rtScore: sql`coalesce(excluded.rt_score, ${ratings.rtScore})`,
          certifiedFresh: sql`excluded.certified_fresh`,
          updatedAt: now,
        },
      });
  }

  // Offers that weren't seen in a complete listing are gone.
  let removed = 0;
  if (completed.length) {
    const del = await db
      .delete(availability)
      .where(and(inArray(availability.provider, completed), lt(availability.lastSeenAt, runStart)))
      .returning({ titleId: availability.titleId });
    removed = del.length;
  }
  await db.execute(sql`update titles set available = exists (select 1 from availability a where a.title_id = titles.id)`);
  return { titles: entries.length, perProvider, removedOffers: removed, packages: Object.fromEntries(packageMap) };
}

/* ---------------------------------------------------------------- enrichment (optional) */

export async function syncEnrichment(db: DB, jw: JustWatchClient) {
  if (process.env.JUSTWATCH_ENRICH === "off") return { skipped: "disabled" };
  const limit = Number(process.env.ENRICH_PER_RUN || 30000);
  const todo = await db
    .select({ id: titles.id, jwId: titles.jwId })
    .from(titles)
    .where(and(eq(titles.available, true), isNull(titles.enrichedAt)))
    .orderBy(sql`${titles.popularity} desc`)
    .limit(limit);

  let done = 0;
  for (let i = 0; i < todo.length; i += 25) {
    const batch = todo.slice(i, i + 25);
    let data: Record<string, unknown>;
    try {
      data = await jw.gql<Record<string, unknown>>(enrichmentQuery(batch.map((b) => b.jwId)), { country: jw.country });
    } catch (err) {
      if (i === 0) return { skipped: `not supported by JustWatch right now (${(err as Error).message})` };
      log("enrich batch failed:", (err as Error).message);
      continue;
    }
    const now = new Date();
    for (const [j, b] of batch.entries()) {
      const e = mapEnrichment(data[`n${j}`]);
      await db
        .update(titles)
        .set({
          ...(e?.originalTitle ? { originalTitle: e.originalTitle } : {}),
          directors: e?.directors ?? [],
          cast: e?.cast ?? [],
          enrichedAt: now,
        })
        .where(eq(titles.id, b.id));
      done++;
    }
  }
  return { enriched: done, queued: todo.length };
}

/* ---------------------------------------------------------------- production countries (optional) */

export async function syncCountries(db: DB, jw: JustWatchClient) {
  if (process.env.JUSTWATCH_COUNTRIES === "off") return { skipped: "disabled" };
  const todo = await db
    .select({ id: titles.id, jwId: titles.jwId })
    .from(titles)
    .where(and(eq(titles.available, true), isNull(titles.countriesAt)))
    .orderBy(sql`${titles.popularity} desc`);

  let done = 0;
  let withCountry = 0;
  for (let i = 0; i < todo.length; i += 50) {
    const batch = todo.slice(i, i + 50);
    let data: Record<string, unknown>;
    try {
      data = await jw.gql<Record<string, unknown>>(countriesQuery(batch.map((b) => b.jwId)), { country: jw.country });
    } catch (err) {
      if (i === 0) return { skipped: `not supported by JustWatch right now (${(err as Error).message})` };
      log("countries batch failed:", (err as Error).message);
      continue;
    }
    const now = new Date();
    for (const [j, b] of batch.entries()) {
      const countries = mapCountries(data[`c${j}`]);
      if (countries.length) withCountry++;
      await db.update(titles).set({ productionCountries: countries, countriesAt: now }).where(eq(titles.id, b.id));
      done++;
    }
    if (i > 0 && i % 5000 === 0) log(`countries: ${done}/${todo.length}`);
  }
  return { checked: done, withCountry };
}

/* ---------------------------------------------------------------- IMDb dataset (fills gaps, refreshes) */

export async function syncImdb(db: DB, download = downloadImdbRatings) {
  const rows = await db
    .select({ id: titles.id, imdbId: titles.imdbId })
    .from(titles)
    .where(sql`${titles.imdbId} is not null`);
  if (!rows.length) return { matched: 0 };
  const map = await download(new Set(rows.map((r) => r.imdbId!)));
  const now = new Date();
  const values = rows
    .filter((r) => map.has(r.imdbId!))
    .map((r) => ({ titleId: r.id, imdbRating: map.get(r.imdbId!)!.rating, imdbVotes: map.get(r.imdbId!)!.votes, imdbUpdatedAt: now }));
  for (let i = 0; i < values.length; i += 1000) {
    await db
      .insert(ratings)
      .values(values.slice(i, i + 1000))
      .onConflictDoUpdate({
        target: ratings.titleId,
        set: {
          imdbRating: sql`excluded.imdb_rating`,
          imdbVotes: sql`excluded.imdb_votes`,
          imdbUpdatedAt: sql`excluded.imdb_updated_at`,
        },
      });
  }
  return { matched: values.length, withImdbId: rows.length };
}
