/**
 * JustWatch – the GraphQL endpoint used by justwatch.com itself.
 * No account, no key. Unofficial: if JustWatch changes the schema, the sync fails until
 * this file is adjusted (your favorites/rules are unaffected – they live in your own DB).
 *
 * Limits: one filter returns at most 1,999 titles (offset + first < 2000), so big catalogs
 * are split into release-year ranges (and genres if a single year is still too big).
 */
import { fetchWithRetry, sleep } from "../http";
import type { ProviderDef, ProviderKey } from "../providers";

export const JW_URL = process.env.JUSTWATCH_URL || "https://apis.justwatch.com/graphql";
export const JW_IMAGES = "https://images.justwatch.com";
export const JW_WEB = "https://www.justwatch.com";
const PAGE = 100;
const MAX_WINDOW = 1999;

export type JwObjectType = "MOVIE" | "SHOW";

export const GENRES: Record<string, string> = {
  act: "Action & Adventure",
  ani: "Animation",
  cmy: "Comedy",
  crm: "Crime",
  doc: "Documentary",
  drm: "Drama",
  eur: "Made in Europe",
  fml: "Kids & Family",
  fnt: "Fantasy",
  hst: "History",
  hrr: "Horror",
  msc: "Music & Musical",
  rly: "Reality TV",
  rma: "Romance",
  scf: "Science-Fiction",
  spt: "Sport",
  trl: "Mystery & Thriller",
  war: "War & Military",
  wsn: "Western",
};

const POPULAR_QUERY = `
query GetPopularTitles($filter: TitleFilter, $country: Country!, $first: Int!, $offset: Int, $offerFilter: OfferFilter!) {
  popularTitles(country: $country, filter: $filter, first: $first, sortBy: POPULAR, sortRandomSeed: 0, offset: $offset) {
    edges {
      node {
        id
        objectType
        ... on Show { totalSeasonCount }
        content(country: $country, language: "en") {
          title
          originalReleaseYear
          runtime
          shortDescription
          fullPath
          genres { shortName }
          externalIds { imdbId tmdbId }
          posterUrl(profile: S332, format: JPG)
          scoring { imdbScore imdbVotes tmdbPopularity tomatoMeter certifiedFresh }
          ... on MovieOrShowContent { ageCertification }
        }
        de: content(country: $country, language: "de") { title }
        offers(country: $country, platform: WEB, filter: $offerFilter) {
          monetizationType
          standardWebURL
          package { shortName clearName }
        }
      }
    }
  }
}`;

const PACKAGES_QUERY = `
query GetProviders($country: Country!) {
  packages(country: $country, platform: WEB, includeAddons: false) {
    shortName
    clearName
    monetizationTypes
  }
}`;

export interface JwTitle {
  jwId: string;
  type: "movie" | "tv";
  titleEn: string;
  titleDe: string | null;
  year: number | null;
  runtimeMin: number | null;
  seasons: number | null;
  ageRating: number | null;
  overviewEn: string | null;
  jwPath: string | null;
  genres: string[];
  imdbId: string | null;
  tmdbId: number | null;
  posterUrl: string | null;
  popularity: number;
  imdbRating: number | null;
  imdbVotes: number | null;
  rtScore: number | null;
  certifiedFresh: boolean | null;
  /** Subscription offers on our providers: provider → direct link */
  offers: Partial<Record<ProviderKey, string | null>>;
}

export class JwError extends Error {}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export class JustWatchClient {
  requests = 0;
  constructor(
    private readonly country = "DE",
    private readonly fetcher: Fetcher = (u, i) => fetchWithRetry(u, i, { retries: 4, timeoutMs: 30000 }),
    private readonly delayMs = Number(process.env.JUSTWATCH_DELAY_MS ?? 250),
  ) {}

  async gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
    if (this.requests > 0 && this.delayMs > 0) await sleep(this.delayMs); // be polite
    this.requests++;
    const res = await this.fetcher(JW_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
        origin: JW_WEB,
        referer: `${JW_WEB}/`,
      },
      body: JSON.stringify({ query, variables }),
    });
    if (!res.ok) throw new JwError(`JustWatch → HTTP ${res.status}`);
    const json = (await res.json()) as { data?: T; errors?: { message: string }[] };
    if (json.errors?.length) throw new JwError(`JustWatch GraphQL: ${json.errors.map((e) => e.message).join("; ")}`);
    if (!json.data) throw new JwError("JustWatch: empty response");
    return json.data;
  }

  async packages() {
    const data = await this.gql<{ packages: { shortName: string; clearName: string; monetizationTypes: string[] | null }[] }>(
      PACKAGES_QUERY,
      { country: this.country },
    );
    return data.packages ?? [];
  }

  /** One page of popular subscription titles for the given packages. */
  async popularPage(opts: {
    packages: string[];
    objectType: JwObjectType;
    offset: number;
    first?: number;
    yearMin?: number;
    yearMax?: number;
    genres?: string[];
    packageMap: Map<string, ProviderKey>;
  }): Promise<{ titles: JwTitle[]; count: number }> {
    const data = await this.gql<{ popularTitles: { edges: { node: unknown }[] } }>(POPULAR_QUERY, {
      country: this.country,
      first: opts.first ?? PAGE,
      offset: opts.offset || null,
      offerFilter: { bestOnly: false },
      filter: {
        packages: opts.packages,
        monetizationTypes: ["FLATRATE"],
        objectTypes: [opts.objectType],
        includeTitlesWithoutUrl: true,
        releaseYear: { min: opts.yearMin ?? null, max: opts.yearMax ?? null },
        ...(opts.genres ? { genres: opts.genres } : {}),
      },
    });
    const edges = data.popularTitles?.edges ?? [];
    const titles = edges
      .map((e, i) => mapNode(e.node, opts.packageMap, opts.offset + i))
      .filter((t): t is JwTitle => t !== null);
    return { titles, count: edges.length };
  }

  /** All titles of one filter window (≤ 1,999). Returns `overflow` when the window is full. */
  async window(opts: Omit<Parameters<JustWatchClient["popularPage"]>[0], "offset" | "first">) {
    const out: JwTitle[] = [];
    let offset = 0;
    while (offset < MAX_WINDOW) {
      const first = Math.min(PAGE, MAX_WINDOW - offset);
      const page = await this.popularPage({ ...opts, offset, first });
      out.push(...page.titles);
      if (page.count < first) return { titles: out, overflow: false };
      offset += first;
    }
    return { titles: out, overflow: true };
  }

  /**
   * Every subscription title of one provider and type. Splits by release year
   * (and by genre for single years) whenever a window hits the 1,999 limit.
   */
  async allTitles(
    packages: string[],
    objectType: JwObjectType,
    packageMap: Map<string, ProviderKey>,
    log: (...a: unknown[]) => void = () => {},
  ): Promise<JwTitle[]> {
    const seen = new Map<string, JwTitle>();
    const add = (ts: JwTitle[]) => ts.forEach((t) => seen.has(t.jwId) || seen.set(t.jwId, t));
    const thisYear = new Date().getUTCFullYear() + 1;

    const first = await this.window({ packages, objectType, packageMap });
    add(first.titles);
    if (!first.overflow) return [...seen.values()];

    const ranges: [number, number][] = [[1900, thisYear]];
    while (ranges.length) {
      const [a, b] = ranges.shift()!;
      const w = await this.window({ packages, objectType, packageMap, yearMin: a, yearMax: b });
      add(w.titles);
      log(`  ${a}–${b}: ${w.titles.length}${w.overflow ? " (splitting)" : ""}, total ${seen.size}`);
      if (!w.overflow) continue;
      if (a < b) {
        const mid = Math.floor((a + b) / 2);
        ranges.unshift([a, mid], [mid + 1, b]);
      } else {
        log(`year ${a} has > ${MAX_WINDOW} titles for ${packages.join(",")}/${objectType}, splitting by genre`);
        for (const g of Object.keys(GENRES)) {
          const gw = await this.window({ packages, objectType, packageMap, yearMin: a, yearMax: a, genres: [g] });
          add(gw.titles);
        }
      }
    }
    return [...seen.values()];
  }
}

/** Maps our providers to JustWatch package short names (defaults ∪ clearName matches, subscription only). */
export function resolvePackages(
  defs: ProviderDef[],
  list: { shortName: string; clearName: string; monetizationTypes: string[] | null }[],
): Map<string, ProviderKey> {
  const map = new Map<string, ProviderKey>();
  for (const def of defs) {
    for (const s of def.jwPackages) map.set(s, def.key);
    for (const p of list) {
      const flat = !p.monetizationTypes || p.monetizationTypes.includes("FLATRATE");
      if (flat && def.namePattern.test(p.clearName.trim()) && p.shortName !== "itu") map.set(p.shortName, def.key);
    }
  }
  return map;
}

/** "16", "FSK 16", "ab 16" → 16. Only the official FSK steps count. */
export function parseAgeRating(v: unknown): number | null {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const m = /(\d{1,2})/.exec(String(v));
  const n = m ? Number(m[1]) : NaN;
  return [0, 6, 12, 16, 18].includes(n) ? n : null;
}

export function absolutePoster(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith("http")) return url;
  return JW_IMAGES + url.replace("{profile}", "s332").replace("{format}", "jpg");
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapNode(node: any, packageMap: Map<string, ProviderKey>, rank = 0): JwTitle | null {
  if (!node?.id || !node.content) return null;
  const c = node.content;
  const type = node.objectType === "SHOW" ? "tv" : node.objectType === "MOVIE" ? "movie" : null;
  if (!type) return null;
  const offers: Partial<Record<ProviderKey, string | null>> = {};
  for (const o of node.offers ?? []) {
    if (o?.monetizationType !== "FLATRATE" && o?.monetizationType !== "FREE" && o?.monetizationType !== "ADS") continue;
    const key = packageMap.get(o.package?.shortName);
    if (!key) continue;
    if (!offers[key]) offers[key] = typeof o.standardWebURL === "string" ? o.standardWebURL : null;
  }
  const s = c.scoring ?? {};
  const imdb = typeof s.imdbScore === "number" && s.imdbScore > 0 ? s.imdbScore : null;
  const rt = typeof s.tomatoMeter === "number" ? Math.round(s.tomatoMeter) : null;
  const tmdbPop = typeof s.tmdbPopularity === "number" ? s.tmdbPopularity : 0;
  const imdbId: string | null = c.externalIds?.imdbId ?? null;
  const tmdbId = Number(c.externalIds?.tmdbId);
  return {
    jwId: String(node.id),
    type,
    titleEn: c.title || "Untitled",
    titleDe: node.de?.title ?? null,
    year: typeof c.originalReleaseYear === "number" ? c.originalReleaseYear : null,
    runtimeMin: typeof c.runtime === "number" && c.runtime > 0 ? c.runtime : null,
    seasons: type === "tv" && typeof node.totalSeasonCount === "number" ? node.totalSeasonCount : null,
    ageRating: parseAgeRating(c.ageCertification),
    overviewEn: c.shortDescription || null,
    jwPath: c.fullPath || null,
    genres: (c.genres ?? []).map((g: { shortName: string }) => GENRES[g.shortName] ?? g.shortName).filter(Boolean),
    imdbId: imdbId && /^tt\d+$/.test(imdbId) ? imdbId : null,
    tmdbId: Number.isFinite(tmdbId) && tmdbId > 0 ? tmdbId : null,
    posterUrl: absolutePoster(c.posterUrl),
    // TMDB popularity when present; otherwise a small rank-based value so order stays sensible.
    popularity: tmdbPop || Math.max(0, 1 - rank / 100000),
    imdbRating: imdb,
    imdbVotes: typeof s.imdbVotes === "number" ? Math.round(s.imdbVotes) : null,
    rtScore: rt != null && rt >= 0 && rt <= 100 ? rt : null,
    certifiedFresh: typeof s.certifiedFresh === "boolean" ? s.certifiedFresh : null,
    offers,
  };
}

/* ------------------------------------------------------------ optional enrichment */

/**
 * Original title + director/creator + top cast, batched via aliases (25 titles per request).
 * These fields aren't used by the public Python client, so they are treated as optional:
 * if JustWatch rejects them, enrichment is skipped and everything else keeps working.
 */
export function enrichmentQuery(ids: string[]) {
  const parts = ids.map(
    (id, i) => `n${i}: node(id: ${JSON.stringify(id)}) {
      ... on MovieOrShow {
        content(country: $country, language: "en") {
          originalTitle
          credits { role name }
        }
      }
    }`,
  );
  return `query Enrich($country: Country!) {\n${parts.join("\n")}\n}`;
}

/** Production countries, batched via aliases. Separate from enrichment so one can fail alone. */
export function countriesQuery(ids: string[]) {
  const parts = ids.map(
    (id, i) => `c${i}: node(id: ${JSON.stringify(id)}) {
      ... on MovieOrShow { content(country: $country, language: "en") { productionCountries } }
    }`,
  );
  return `query Countries($country: Country!) {\n${parts.join("\n")}\n}`;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapCountries(node: any): string[] {
  const list = node?.content?.productionCountries;
  if (!Array.isArray(list)) return [];
  return [...new Set(list.filter((c: unknown) => typeof c === "string" && /^[A-Z]{2}$/i.test(c)).map((c: string) => c.toUpperCase()))];
}

export interface Enrichment {
  originalTitle: string | null;
  directors: string[];
  cast: string[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapEnrichment(node: any): Enrichment | null {
  const c = node?.content;
  if (!c) return null;
  const credits: { role?: string; name?: string }[] = Array.isArray(c.credits) ? c.credits : [];
  const names = (role: string, n: number) =>
    [...new Set(credits.filter((x) => x.role === role && x.name).map((x) => x.name!))].slice(0, n);
  return {
    originalTitle: c.originalTitle || null,
    directors: names("DIRECTOR", 3),
    cast: names("ACTOR", 3),
  };
}
