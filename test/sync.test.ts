import { beforeAll, describe, expect, it } from "vitest";
import path from "node:path";
import { sql } from "drizzle-orm";
import { makeCatalog, fakeFetcher, type FakeTitle } from "./fake-justwatch";

process.env.DATABASE_URL = "pglite://memory";
process.env.IMDB_DATASET = "off";

const { migrateDb } = await import("@/lib/db/migrate");
const { query } = await import("@/lib/db");
const { runSync } = await import("@/lib/sync/run");
const { JustWatchClient } = await import("@/lib/sync/justwatch");
const { browse, parseFilters } = await import("@/lib/catalog");
const { resolveProviderUrl } = await import("@/lib/links");

let catalog: FakeTitle[];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let db: any;

beforeAll(async () => {
  db = await migrateDb(path.resolve(__dirname, "../drizzle"));
  catalog = makeCatalog();
});

const client = (cat: FakeTitle[], enrich: "ok" | "error" = "ok", countries: "ok" | "error" = "ok") =>
  new JustWatchClient("DE", fakeFetcher(cat, { enrich, countries }).fetcher, 0);

describe("full sync against fake JustWatch", () => {
  it("loads every title once, even across the 1,999-result limit and multiple services", async () => {
    const r = await runSync({ jw: client(catalog), trigger: "test" });
    expect(r.errors).toEqual([]);
    expect(r.status).toBe("success");
    const [{ n }] = await query<{ n: number }>(db, sql`select count(*)::int as n from titles where available`);
    expect(n).toBe(catalog.length); // no duplicates, nothing missing
    expect((r.stats.countries as { checked: number }).checked).toBe(catalog.length);
    const [{ shared }] = await query<{ shared: number }>(
      db,
      sql`select count(*)::int as shared from (select title_id from availability group by title_id having count(*) > 1) x`,
    );
    expect(shared).toBe(30); // on Netflix + Prime → one title, two services
  });

  it("stores direct links, ratings, German title and enrichment", async () => {
    const [t] = await query<Record<string, unknown>>(
      db,
      sql`select t.*, r.imdb_rating, r.rt_score from titles t join ratings r on r.title_id = t.id where jw_id = 'ts400000'`,
    );
    expect(t.title_local).toBe("Apple Show 0 (DE)");
    expect(t.original_title).toBe("Original ts400000");
    expect(t.cast).toEqual(["Actor A", "Actor B"]);
    expect(t.imdb_rating).toBeCloseTo(8.1);
    expect(t.rt_score).toBe(93);
    expect(t.seasons).toBe(3);
    const url = await resolveProviderUrl(t.id as number, "apple");
    expect(url).toBe("https://example.test/atp/ts400000");
    const fallback = await resolveProviderUrl(t.id as number, "netflix");
    expect(fallback).toMatch(/^https:\/\/www\.netflix\.com\/search\?q=/);
  });

  it("ignores the Apple TV store (rent/buy) and unrelated services", async () => {
    const rows = await query<{ provider: string }>(db, sql`select distinct provider from availability order by 1`);
    expect(rows.map((r) => r.provider)).toEqual(["apple", "disney", "netflix", "prime"]);
  });

  it("removes offers that left a service, keeps personal marks", async () => {
    const [gone] = await query<{ id: number }>(db, sql`select id from titles where jw_id = 'tm200005'`);
    await db.execute(sql`insert into user_title_state (profile_id, title_id, favorite) values (1, ${gone.id}, true)`);
    const smaller = catalog.filter((t) => t.id !== "tm200005");
    const r = await runSync({ jw: client(smaller), trigger: "test", phases: ["catalog"] });
    expect(r.status).toBe("success");
    const [t] = await query<{ available: boolean }>(db, sql`select available from titles where id = ${gone.id}`);
    expect(t.available).toBe(false);
    const [s] = await query<{ favorite: boolean }>(db, sql`select favorite from user_title_state where title_id = ${gone.id}`);
    expect(s.favorite).toBe(true);
  });

  it("keeps working when JustWatch rejects the production-country field", async () => {
    await db.execute(sql`update titles set countries_at = null where jw_id = 'tm200002'`);
    const r = await runSync({ jw: client(catalog, "ok", "error"), trigger: "test", phases: ["countries"] });
    expect(r.status).toBe("success");
    expect(String((r.stats.countries as { skipped?: string }).skipped)).toMatch(/not supported/);
    await runSync({ jw: client(catalog), trigger: "test", phases: ["countries"] });
  });

  it("keeps working when JustWatch rejects the optional enrichment fields", async () => {
    await db.execute(sql`update titles set enriched_at = null where jw_id = 'tm200001'`);
    const r = await runSync({ jw: client(catalog, "error"), trigger: "test", phases: ["enrich"] });
    expect(r.status).toBe("success");
    expect(String((r.stats.enrich as { skipped?: string }).skipped)).toMatch(/not supported/);
  });
});

describe("browse, filters and hide rules", () => {
  it("filters by service and type", async () => {
    const { total } = await browse(parseFilters({ providers: "apple", type: "tv" }));
    expect(total).toBe(25);
  });

  it("hide rules: genre, minimum IMDb, person – favorites stay visible", async () => {
    const before = (await browse(parseFilters({}))).total;
    await db.execute(sql`insert into hide_rules (profile_id, kind, value) values (1, 'genre', 'Reality TV')`);
    const afterGenre = (await browse(parseFilters({}))).total;
    expect(before - afterGenre).toBe(700); // every 6th Prime movie
    await db.execute(sql`insert into hide_rules (profile_id, kind, value) values (1, 'person', 'adam sandler')`);
    const afterPerson = (await browse(parseFilters({}))).total;
    expect(afterPerson).toBeLessThan(afterGenre);
    await db.execute(sql`insert into hide_rules (profile_id, kind, value) values (1, 'min_imdb', '6')`);
    const afterMin = (await browse(parseFilters({}))).total;
    expect(afterMin).toBeLessThan(afterPerson);
    // Disney shows have no IMDb score → kept by default ("unrated passes");
    // 4 of them are hidden by the person rule (fake director on ids ending in 7).
    expect((await browse(parseFilters({ providers: "disney" }))).total).toBe(36);
    await db.execute(sql`update profiles set unrated_passes_min_rating = false where id = 1`);
    expect((await browse(parseFilters({ providers: "disney" }))).total).toBe(0);
    // rules can be switched off in the UI
    expect((await browse(parseFilters({ providers: "disney", rules: "off" }))).total).toBe(40);
    await db.execute(sql`update profiles set unrated_passes_min_rating = true where id = 1`);
    await db.execute(sql`delete from hide_rules`);
  });

  it("combined genre rule: Animation + Kids & Family hides cartoons, keeps adult animation and anime", async () => {
    const anim = async () => (await browse(parseFilters({ genres: "Animation" }))).total;
    expect(await anim()).toBe(35);
    await db.execute(sql`insert into hide_rules (profile_id, kind, value) values (1, 'genre_combo', 'Animation+Kids & Family')`);
    expect(await anim()).toBe(25); // 10 Brick Ninjas gone
    expect((await browse(parseFilters({ q: "Brick Ninjas" }))).total).toBe(0);
    // Kids & Family without Animation (Disney live-action family shows) stays
    expect((await browse(parseFilters({ providers: "disney" }))).total).toBe(40);
    await db.execute(sql`delete from hide_rules`);
  });

  it("genre from countries: Animation from JP/KR/CN hides anime only", async () => {
    await db.execute(sql`insert into hide_rules (profile_id, kind, value) values (1, 'genre_country', 'Animation|JP,KR,CN,TW,HK')`);
    expect((await browse(parseFilters({ genres: "Animation" }))).total).toBe(15); // 10 cartoons + 5 adult US
    expect((await browse(parseFilters({ q: "Anime Show" }))).total).toBe(0);
    // Japanese non-animation would stay: country alone is not enough
    await db.execute(sql`update titles set production_countries = '{JP}' where jw_id = 'tm200003'`);
    expect((await browse(parseFilters({ q: "Netflix Movie 3" }))).items.map((i) => i.title_en)).toContain("Netflix Movie 3");
    await db.execute(sql`delete from hide_rules`);
  });

  it("FSK filter: single age, several ages, unknown", async () => {
    const n = async (age: string) => (await browse(parseFilters({ providers: "netflix", type: "movie", age }))).total;
    expect(await n("18")).toBe(20); // 120 Netflix movies, every 6th is 18
    expect(await n("16")).toBe(39); // "16" and "FSK 16" (40) minus tm200005, removed by an earlier test
    expect(await n("0,6")).toBe(40);
    expect(await n("none")).toBe(30); // the 30 Prime movies also on Netflix have no rating
    const [t] = await query<{ age_rating: number; age_label: string }>(db, sql`select age_rating, age_label from titles where jw_id = 'tm200004'`);
    expect(t).toEqual({ age_rating: 18, age_label: "18" });
  });

  it("Best rated: vote-weighted IMDb + RT beats niche titles and is the default sort", async () => {
    const id = async (jw: string) => (await query<{ id: number }>(db, sql`select id from titles where jw_id = ${jw}`))[0].id;
    const niche = await id("tm200010"); // 9.5 with 40 votes, no RT
    const classic = await id("tm200011"); // 8.7 with 400k votes, RT 95
    const solid = await id("tm200012"); // 8.0 with 200k votes, no RT
    const special = await id("tm200013"); // 8.0 with 1,000 votes, RT 100 (few reviews)
    await db.execute(sql`update ratings set imdb_rating = 9.5, imdb_votes = 40, rt_score = null where title_id = ${niche}`);
    await db.execute(sql`update ratings set imdb_rating = 8.7, imdb_votes = 400000, rt_score = 95 where title_id = ${classic}`);
    await db.execute(sql`update ratings set imdb_rating = 8.0, imdb_votes = 200000, rt_score = null where title_id = ${solid}`);
    await db.execute(sql`update ratings set imdb_rating = 8.0, imdb_votes = 1000, rt_score = 100 where title_id = ${special}`);
    const f = parseFilters({ q: "Netflix Movie 1" });
    expect(f.sort).toBe("best");
    const order = (await browse(f)).items.map((i) => i.id);
    expect(order.indexOf(classic)).toBeLessThan(order.indexOf(solid));
    expect(order.indexOf(solid)).toBeLessThan(order.indexOf(niche));
    expect(order.indexOf(solid)).toBeLessThan(order.indexOf(special)); // RT 100 % with few reviews doesn't lift it
  });

  it("hidden titles disappear and show up under 'Hidden titles'", async () => {
    const { items } = await browse(parseFilters({ providers: "netflix", sort: "title" }));
    const target = items[0];
    await db.execute(sql`insert into user_title_state (profile_id, title_id, hidden) values (1, ${target.id}, true)
      on conflict (profile_id, title_id) do update set hidden = true`);
    const after = await browse(parseFilters({ providers: "netflix", sort: "title" }));
    expect(after.items.find((i) => i.id === target.id)).toBeUndefined();
    const hidden = await browse(parseFilters({ status: "hidden" }));
    expect(hidden.items.map((i) => i.id)).toContain(target.id);
  });

  it("search matches original, English and German titles and people", async () => {
    expect((await browse(parseFilters({ q: "Apple Show 1" }))).total).toBeGreaterThan(0);
    expect((await browse(parseFilters({ q: "(DE)" }))).total).toBeGreaterThan(0);
    expect((await browse(parseFilters({ q: "Original ts4000" }))).total).toBeGreaterThan(0);
    expect((await browse(parseFilters({ q: "Jane Director" }))).total).toBeGreaterThan(0);
  });
});
