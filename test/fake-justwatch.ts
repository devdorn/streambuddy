/** In-memory stand-in for JustWatch's GraphQL endpoint (respects the 1,999-result window). */
export interface FakeTitle {
  id: string;
  type: "MOVIE" | "SHOW";
  title: string;
  year: number;
  genres: string[];
  packages: string[];
  imdb?: number;
  rt?: number;
  countries?: string[];
  age?: string;
}

export function makeCatalog(): FakeTitle[] {
  const out: FakeTitle[] = [];
  const genres = ["act", "drm", "cmy", "hrr", "rly", "doc"];
  // 4,200 Prime movies spread over 70 years → forces year splitting.
  for (let i = 0; i < 4200; i++)
    out.push({
      id: `tm${100000 + i}`,
      type: "MOVIE",
      title: `Prime Movie ${i}`,
      year: 1956 + (i % 70),
      genres: [genres[i % genres.length]],
      packages: i < 30 ? ["amp", "nfx"] : ["amp"], // first 30 also on Netflix → must be deduplicated
      imdb: 4 + (i % 60) / 10,
      rt: i % 3 === 0 ? undefined : (i * 7) % 101,
    });
  for (let i = 0; i < 120; i++)
    out.push({ id: `tm${200000 + i}`, type: "MOVIE", title: `Netflix Movie ${i}`, year: 2000 + (i % 25), genres: ["cmy"], packages: ["nfx"], imdb: 6.5, age: ["0", "6", "12", "16", "18", "FSK 16"][i % 6] });
  for (let i = 0; i < 40; i++)
    out.push({ id: `ts${300000 + i}`, type: "SHOW", title: `Disney Show ${i}`, year: 2015 + (i % 10), genres: ["fml"], packages: ["dnp"] });
  // 20 anime series (Japan) on Netflix, 10 kids' cartoons (Denmark) on Prime, 5 adult animation (US) on Netflix
  for (let i = 0; i < 20; i++)
    out.push({ id: `ts${500000 + i}`, type: "SHOW", title: `Anime Show ${i}`, year: 2010 + i, genres: ["ani", "act"], packages: ["nfx"], countries: ["JP"] });
  for (let i = 0; i < 10; i++)
    out.push({ id: `ts${600000 + i}`, type: "SHOW", title: `Brick Ninjas ${i}`, year: 2011 + i, genres: ["ani", "fml", "act"], packages: ["amp"], countries: ["DK", "CA"] });
  for (let i = 0; i < 5; i++)
    out.push({ id: `ts${700000 + i}`, type: "SHOW", title: `Adult Animation ${i}`, year: 2020 + i, genres: ["ani", "scf"], packages: ["nfx"], countries: ["US"] });
  for (let i = 0; i < 25; i++)
    out.push({ id: `ts${400000 + i}`, type: "SHOW", title: `Apple Show ${i}`, year: 2020 + (i % 6), genres: ["scf", "drm"], packages: ["atp"], imdb: 8.1, rt: 93 });
  return out;
}

const PACKAGE_NAMES: Record<string, string> = {
  nfx: "Netflix",
  dnp: "Disney Plus",
  amp: "Amazon Prime Video",
  atp: "Apple TV",
  itu: "Apple TV",
  mbi: "MUBI",
};

function node(t: FakeTitle) {
  return {
    id: t.id,
    objectType: t.type,
    ...(t.type === "SHOW" ? { totalSeasonCount: 3 } : {}),
    content: {
      title: t.title,
      originalReleaseYear: t.year,
      runtime: t.type === "MOVIE" ? 101 : 45,
      shortDescription: `About ${t.title}.`,
      fullPath: `/de/film/${t.id}`,
      genres: t.genres.map((g) => ({ shortName: g })),
      externalIds: { imdbId: `tt${t.id.slice(2)}`, tmdbId: t.id.slice(2) },
      posterUrl: `/poster/${t.id}/s332/poster.jpg`,
      scoring: { imdbScore: t.imdb ?? null, imdbVotes: 1234, tmdbPopularity: 10, tomatoMeter: t.rt ?? null, certifiedFresh: false },
      ageCertification: t.age ?? null,
    },
    local: { title: `${t.title} (DE)` },
    offers: t.packages.map((p) => ({
      monetizationType: "FLATRATE",
      standardWebURL: `https://example.test/${p}/${t.id}`,
      package: { shortName: p, clearName: PACKAGE_NAMES[p] },
    })),
  };
}

export function fakeFetcher(catalog: FakeTitle[], opts: { enrich?: "ok" | "error"; countries?: "ok" | "error" } = {}) {
  const byId = new Map(catalog.map((t) => [t.id, t]));
  let calls = 0;
  const fetcher = async (_url: string, init: RequestInit) => {
    calls++;
    const body = JSON.parse(String(init.body));
    const q: string = body.query;
    const v = body.variables;
    const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { "content-type": "application/json" } });

    if (q.includes("GetProviders"))
      return json({
        data: {
          packages: Object.entries(PACKAGE_NAMES).map(([shortName, clearName]) => ({
            shortName,
            clearName,
            monetizationTypes: shortName === "itu" ? ["BUY", "RENT"] : ["FLATRATE"],
          })),
        },
      });

    if (q.includes("GetPopularTitles")) {
      const f = v.filter;
      const first = v.first as number;
      const offset = (v.offset as number | null) ?? 0;
      if (offset + first >= 2000) return json({ data: { popularTitles: { edges: [] } } });
      const list = catalog.filter(
        (t) =>
          t.packages.some((p) => f.packages.includes(p)) &&
          f.objectTypes.includes(t.type) &&
          (f.releaseYear?.min == null || t.year >= f.releaseYear.min) &&
          (f.releaseYear?.max == null || t.year <= f.releaseYear.max) &&
          (!f.genres || t.genres.some((g) => f.genres.includes(g))),
      );
      return json({ data: { popularTitles: { edges: list.slice(offset, offset + first).map((t) => ({ node: node(t) })) } } });
    }

    if (q.includes("query Enrich")) {
      if (opts.enrich === "error") return json({ errors: [{ message: 'Cannot query field "originalTitle"' }] });
      const ids = [...q.matchAll(/(n\d+): node\(id: "([^"]+)"\)/g)];
      const data: Record<string, unknown> = {};
      for (const [, alias, id] of ids)
        data[alias] = {
          content: {
            originalTitle: `Original ${id}`,
            credits: [
              { role: "DIRECTOR", name: id.endsWith("7") ? "Adam Sandler" : "Jane Director" },
              { role: "ACTOR", name: "Actor A" },
              { role: "ACTOR", name: "Actor B" },
            ],
          },
        };
      return json({ data });
    }
    if (q.includes("query Countries")) {
      if (opts.countries === "error") return json({ errors: [{ message: 'Cannot query field "productionCountries"' }] });
      const data: Record<string, unknown> = {};
      for (const [, alias, id] of q.matchAll(/(c\d+): node\(id: "([^"]+)"\)/g))
        data[alias] = { content: { productionCountries: byId.get(id)?.countries ?? ["US"] } };
      return json({ data });
    }
    return new Response("unknown query", { status: 400 });
  };
  return { fetcher, calls: () => calls };
}
