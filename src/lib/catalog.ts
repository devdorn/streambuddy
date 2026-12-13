import { sql, type SQL } from "drizzle-orm";
import { getDb, query } from "./db";
import { PROVIDER_KEYS } from "./providers";
import { AGE_BUCKETS } from "./locale";

export const PROFILE_ID = 1; // Phase 1: single profile
export const PAGE_SIZE = 48;

export type StatusFilter = "all" | "favorites" | "watchlist" | "watched" | "unwatched" | "hidden";
export type SortKey = "best" | "popularity" | "imdb" | "rt" | "year" | "title" | "added";

/**
 * Quality score 0–10 for "Best rated".
 * Based on IMDb, vote-weighted (Bayesian average like IMDb's Top 250): with few votes the
 * rating is pulled towards 6.5, so a 9.5 with 40 votes doesn't beat an 8.7 with 400k.
 * Rotten Tomatoes' Tomatometer is the share of positive reviews and JustWatch doesn't say how
 * many reviews there are – a special with 6 friendly reviews shows 100 %. So RT only counts
 * (25 %) for widely seen titles (≥ 20k IMDb votes), where there are reliably enough reviews.
 * Titles with only an RT score are pulled strongly towards the middle.
 */
const IMDB_PRIOR = 6.5;
const IMDB_MIN_VOTES = 10000;
const RT_MIN_IMDB_VOTES = 20000;
const RT_WEIGHT = 0.25;
const imdbAdj = sql`((coalesce(r.imdb_votes, 0)::float8 / (coalesce(r.imdb_votes, 0) + ${IMDB_MIN_VOTES})) * r.imdb_rating
  + (${IMDB_MIN_VOTES}::float8 / (coalesce(r.imdb_votes, 0) + ${IMDB_MIN_VOTES})) * ${IMDB_PRIOR})`;
export const bestScore = sql`(case
  when r.imdb_rating is not null and r.rt_score is not null and coalesce(r.imdb_votes, 0) >= ${RT_MIN_IMDB_VOTES}
    then ${1 - RT_WEIGHT} * ${imdbAdj} + ${RT_WEIGHT} * (r.rt_score / 10.0)
  when r.imdb_rating is not null then ${imdbAdj}
  when r.rt_score is not null then 0.3 * (r.rt_score / 10.0) + 0.7 * ${IMDB_PRIOR}
  else null end)`;

export interface BrowseFilters {
  q: string;
  type: "" | "movie" | "tv";
  providers: string[];
  genres: string[];
  yearFrom: number | null;
  yearTo: number | null;
  minImdb: number | null;
  minRt: number | null;
  /** Age buckets to include (see AGE_BUCKETS: "0","6","12","16","18") and/or "none" (unknown). Empty = all. */
  ages: string[];
  status: StatusFilter;
  sort: SortKey;
  page: number;
  applyRules: boolean;
}

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const many = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v : v ? v.split(",") : []).map((s) => s.trim()).filter(Boolean);
const num = (v: string | string[] | undefined) => {
  const s = one(v);
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

export function parseFilters(sp: SP): BrowseFilters {
  const type = one(sp.type);
  const status = one(sp.status) as StatusFilter;
  const sort = one(sp.sort) as SortKey;
  return {
    q: one(sp.q).trim().slice(0, 100),
    type: type === "movie" || type === "tv" ? type : "",
    providers: many(sp.providers).filter((p) => PROVIDER_KEYS.includes(p as never)),
    genres: many(sp.genres),
    yearFrom: num(sp.yearFrom),
    yearTo: num(sp.yearTo),
    minImdb: num(sp.minImdb),
    minRt: num(sp.minRt),
    ages: many(sp.age).filter((a) => ["0", "6", "12", "16", "18", "none"].includes(a)),
    status: ["all", "favorites", "watchlist", "watched", "unwatched", "hidden"].includes(status) ? status : "all",
    sort: ["best", "popularity", "imdb", "rt", "year", "title", "added"].includes(sort) ? sort : "best",
    page: Math.max(1, Math.floor(num(sp.page) ?? 1)),
    applyRules: one(sp.rules) !== "off",
  };
}

export interface TitleRow {
  id: number;
  type: "movie" | "tv";
  tmdb_id: number | null;
  jw_path: string | null;
  imdb_id: string | null;
  original_title: string;
  title_en: string | null;
  title_local: string | null;
  overview_en: string | null;
  year: number | null;
  runtime_min: number | null;
  seasons: number | null;
  age_rating: number | null;
  age_label: string | null;
  genres: string[];
  directors: string[];
  cast: string[];
  production_countries: string[];
  poster_path: string | null;
  available: boolean;
  providers: string[];
  imdb_rating: number | null;
  imdb_votes: number | null;
  rt_score: number | null;
  certified_fresh: boolean | null;
  favorite: boolean;
  hidden: boolean;
  watchlist: boolean;
  watched: boolean;
}

const like = (s: string) => `%${s.replace(/[\\%_]/g, (m) => "\\" + m)}%`;

/** SQL predicate implementing the profile's hide rules (genre, min rating, keyword, person). */
function rulesPredicate(profileId: number): SQL {
  return sql`not exists (
    select 1 from hide_rules hr where hr.profile_id = ${profileId} and (
         (hr.kind = 'genre'   and hr.value = any(t.genres))
      or (hr.kind = 'genre_combo' and t.genres @> string_to_array(hr.value, '+'))
      or (hr.kind = 'genre_country' and split_part(hr.value, '|', 1) = any(t.genres)
                                    and t.production_countries && string_to_array(split_part(hr.value, '|', 2), ','))
      or (hr.kind = 'keyword' and (t.original_title ilike '%' || hr.value || '%'
                                   or coalesce(t.title_en,'') ilike '%' || hr.value || '%'
                                   or coalesce(t.title_local,'') ilike '%' || hr.value || '%'
                                   or coalesce(t.overview_en,'') ilike '%' || hr.value || '%'))
      or (hr.kind = 'person'  and array_to_string(t.directors || t."cast", '|') ilike '%' || hr.value || '%')
      or (hr.kind = 'min_imdb' and (case when r.imdb_rating is null then not p.unrated_passes_min_rating
                                         else r.imdb_rating < hr.value::real end))
      or (hr.kind = 'min_rt'   and (case when r.rt_score is null then not p.unrated_passes_min_rating
                                         else r.rt_score < hr.value::real end))
    ))`;
}

const SELECT_COLUMNS = sql`
  t.id, t.type, t.tmdb_id, t.jw_path, t.imdb_id, t.original_title, t.title_en, t.title_local, t.overview_en,
  t.year, t.runtime_min, t.seasons, t.age_rating, t.age_label, t.genres, t.directors, t."cast", t.production_countries, t.poster_path, t.available,
  coalesce((select array_agg(a.provider order by a.provider) from availability a where a.title_id = t.id), '{}') as providers,
  r.imdb_rating, r.imdb_votes, r.rt_score, r.certified_fresh,
  coalesce(s.favorite,false) as favorite, coalesce(s.hidden,false) as hidden,
  coalesce(s.watchlist,false) as watchlist, coalesce(s.watched,false) as watched`;

const FROM = (profileId: number) => sql`
  from titles t
  join profiles p on p.id = ${profileId}
  left join ratings r on r.title_id = t.id
  left join user_title_state s on s.title_id = t.id and s.profile_id = p.id`;

export async function browse(f: BrowseFilters, profileId = PROFILE_ID) {
  const db = await getDb();
  const where: SQL[] = [sql`t.available`];

  if (f.q) {
    const q = like(f.q);
    where.push(sql`(t.original_title ilike ${q} or t.title_en ilike ${q} or t.title_local ilike ${q}
      or array_to_string(t.directors || t."cast", '|') ilike ${q})`);
  }
  if (f.type) where.push(sql`t.type = ${f.type}`);
  if (f.providers.length)
    where.push(sql`exists (select 1 from availability a where a.title_id = t.id and a.provider in (${sql.join(
      f.providers.map((p) => sql`${p}`),
      sql`, `,
    )}))`);
  if (f.genres.length)
    where.push(sql`t.genres && array[${sql.join(
      f.genres.map((g) => sql`${g}`),
      sql`, `,
    )}]::text[]`);
  if (f.yearFrom != null) where.push(sql`t.year >= ${f.yearFrom}`);
  if (f.yearTo != null) where.push(sql`t.year <= ${f.yearTo}`);
  if (f.minImdb != null) where.push(sql`r.imdb_rating >= ${f.minImdb}`);
  if (f.minRt != null) where.push(sql`r.rt_score >= ${f.minRt}`);
  if (f.ages.length) {
    const parts: SQL[] = AGE_BUCKETS.filter((b) => f.ages.includes(b.key)).map(
      (b) => sql`t.age_rating between ${b.min} and ${b.max}`,
    );
    if (f.ages.includes("none")) parts.push(sql`t.age_rating is null`);
    where.push(sql`(${sql.join(parts, sql` or `)})`);
  }

  switch (f.status) {
    case "hidden":
      where.push(sql`coalesce(s.hidden,false)`);
      break;
    case "favorites":
      where.push(sql`coalesce(s.favorite,false)`);
      break;
    case "watchlist":
      where.push(sql`coalesce(s.watchlist,false)`);
      break;
    case "watched":
      where.push(sql`coalesce(s.watched,false)`);
      break;
    case "unwatched":
      where.push(sql`not coalesce(s.watched,false)`);
      break;
  }
  if (f.status !== "hidden") {
    where.push(sql`not coalesce(s.hidden,false)`);
    // Rules never hide what you explicitly marked as favorite / watchlist.
    if (f.applyRules)
      where.push(sql`(coalesce(s.favorite,false) or coalesce(s.watchlist,false) or ${rulesPredicate(profileId)})`);
  }

  const order = {
    best: sql`${bestScore} desc nulls last, t.popularity desc`,
    popularity: sql`t.popularity desc`,
    imdb: sql`r.imdb_rating desc nulls last, r.imdb_votes desc nulls last`,
    rt: sql`r.rt_score desc nulls last, r.imdb_rating desc nulls last`,
    year: sql`t.year desc nulls last, t.popularity desc`,
    title: sql`lower(coalesce(t.title_en, t.original_title)) asc`,
    added: sql`t.created_at desc, t.popularity desc`,
  }[f.sort];

  const rows = await query<TitleRow & { total: number }>(
    db,
    sql`select ${SELECT_COLUMNS}, count(*) over()::int as total
        ${FROM(profileId)}
        where ${sql.join(where, sql` and `)}
        order by ${order}, t.id
        limit ${PAGE_SIZE} offset ${(f.page - 1) * PAGE_SIZE}`,
  );
  return { items: rows as TitleRow[], total: rows[0]?.total ?? 0 };
}

export async function getTitle(id: number, profileId = PROFILE_ID): Promise<TitleRow | null> {
  const db = await getDb();
  const [row] = await query<TitleRow>(db, sql`select ${SELECT_COLUMNS} ${FROM(profileId)} where t.id = ${id}`);
  return row ?? null;
}

/** Is this title currently hidden by a rule? (shown on the detail page) */
export async function hiddenByRules(id: number, profileId = PROFILE_ID): Promise<boolean> {
  const db = await getDb();
  const [row] = await query<{ hidden: boolean }>(
    db,
    sql`select not ${rulesPredicate(profileId)} as hidden ${FROM(profileId)} where t.id = ${id}`,
  );
  return !!row?.hidden;
}

export async function listGenres(): Promise<string[]> {
  const db = await getDb();
  const rows = await query<{ g: string }>(
    db,
    sql`select distinct unnest(genres) as g from titles where available order by 1`,
  );
  return rows.map((r) => r.g);
}

export async function catalogStats() {
  const db = await getDb();
  const [totals] = await query<{
    titles: number;
    movies: number;
    series: number;
    with_imdb: number;
    with_rt: number;
    with_countries: number;
  }>(
    db,
    sql`select count(*)::int as titles,
          count(*) filter (where t.type='movie')::int as movies,
          count(*) filter (where t.type='tv')::int as series,
          count(r.imdb_rating)::int as with_imdb,
          count(r.rt_score)::int as with_rt,
          count(*) filter (where cardinality(t.production_countries) > 0)::int as with_countries
        from titles t left join ratings r on r.title_id = t.id where t.available`,
  );
  const perProvider = await query<{ provider: string; n: number }>(
    db,
    sql`select a.provider, count(*)::int as n from availability a join titles t on t.id = a.title_id
        where t.available group by 1 order by 1`,
  );
  const [hiddenByRule] = await query<{ n: number }>(
    db,
    sql`select count(*)::int as n ${FROM(PROFILE_ID)} where t.available and not coalesce(s.hidden,false)
        and not (coalesce(s.favorite,false) or coalesce(s.watchlist,false)) and not ${rulesPredicate(PROFILE_ID)}`,
  );
  return { ...totals, perProvider, hiddenByRules: hiddenByRule?.n ?? 0 };
}
