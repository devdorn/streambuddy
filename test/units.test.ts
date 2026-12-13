import { describe, expect, it } from "vitest";
import { imdbToStars, rtToStars, formatRt } from "@/lib/ratings";
import { mapNode, resolvePackages, absolutePoster } from "@/lib/sync/justwatch";
import { parseAgeRating, primeSearchUrl, appleSearchUrl, localLanguage } from "@/lib/locale";
import { parseRatingsTsv } from "@/lib/sync/imdb";
import { PROVIDERS } from "@/lib/providers";

describe("ratings → 5 stars", () => {
  it("rounds to half stars", () => {
    expect(imdbToStars(8.7)).toBe(4.5);
    expect(imdbToStars(7.4)).toBe(3.5);
    expect(rtToStars(82)).toBe(4);
    expect(rtToStars(95)).toBe(5);
    expect(rtToStars(null)).toBeNull();
    expect(formatRt(82)).toBe("82%");
  });
});

describe("JustWatch mapping", () => {
  const pm = resolvePackages(PROVIDERS, [
    { shortName: "nfa", clearName: "Netflix basic with Ads", monetizationTypes: ["ADS"] },
    { shortName: "itu", clearName: "Apple TV", monetizationTypes: ["BUY", "RENT"] },
    { shortName: "atp", clearName: "Apple TV", monetizationTypes: ["FLATRATE"] },
    { shortName: "amz", clearName: "Amazon Video", monetizationTypes: ["BUY", "RENT"] },
  ]);
  it("resolves packages and excludes stores", () => {
    expect(pm.get("nfx")).toBe("netflix");
    expect(pm.get("atp")).toBe("apple");
    expect(pm.has("itu")).toBe(false);
    expect(pm.has("amz")).toBe(false);
  });
  it("maps a node and keeps only subscription offers", () => {
    const t = mapNode(
      {
        id: "tm1",
        objectType: "MOVIE",
        content: {
          title: "Dune",
          originalReleaseYear: 2021,
          runtime: 155,
          genres: [{ shortName: "scf" }],
          externalIds: { imdbId: "tt1160419", tmdbId: "438631" },
          posterUrl: "/poster/1/s332/dune.jpg",
          scoring: { imdbScore: 8, tomatoMeter: 83 },
        },
        offers: [
          { monetizationType: "BUY", package: { shortName: "itu" }, standardWebURL: "https://tv.apple.com/buy" },
          { monetizationType: "FLATRATE", package: { shortName: "nfx" }, standardWebURL: "https://www.netflix.com/title/1" },
        ],
      },
      pm,
    )!;
    expect(t.type).toBe("movie");
    expect(t.genres).toEqual(["Science-Fiction"]);
    expect(t.offers).toEqual({ netflix: "https://www.netflix.com/title/1" });
    expect(t.rtScore).toBe(83);
    expect(t.tmdbId).toBe(438631);
    expect(t.posterUrl).toBe("https://images.justwatch.com/poster/1/s332/dune.jpg");
  });
  it("parses FSK values (DE)", () => {
    expect(parseAgeRating("16", "DE")).toEqual({ min: 16, label: "16" });
    expect(parseAgeRating("FSK 12", "DE")).toEqual({ min: 12, label: "12" });
    expect(parseAgeRating(0, "DE")).toEqual({ min: 0, label: "0" });
    expect(parseAgeRating("TV-MA", "DE")).toBeNull();
    expect(parseAgeRating("14", "DE")).toBeNull();
    expect(parseAgeRating(null, "DE")).toBeNull();
  });
  it("parses US and UK ratings, and plain numbers elsewhere", () => {
    expect(parseAgeRating("PG-13", "US")).toEqual({ min: 13, label: "PG-13" });
    expect(parseAgeRating("TV-MA", "US")).toEqual({ min: 17, label: "TV-MA" });
    expect(parseAgeRating("G", "US")).toEqual({ min: 0, label: "G" });
    expect(parseAgeRating("12A", "GB")).toEqual({ min: 12, label: "12A" });
    expect(parseAgeRating("15", "GB")).toEqual({ min: 15, label: "15" });
    expect(parseAgeRating("16", "FR")).toEqual({ min: 16, label: "16" });
  });
  it("country-specific search links and language", () => {
    expect(primeSearchUrl("Dark", "US")).toBe("https://www.amazon.com/gp/video/search?phrase=Dark");
    expect(primeSearchUrl("Dark", "NO")).toBe("https://www.primevideo.com/search?phrase=Dark");
    expect(appleSearchUrl("Dark", "AT")).toBe("https://tv.apple.com/at/search?term=Dark");
    expect(localLanguage("AT")).toBe("de");
    expect(localLanguage("US")).toBe("en");
  });
  it("fills poster placeholders", () => {
    expect(absolutePoster("/poster/9/{profile}/x.{format}")).toBe("https://images.justwatch.com/poster/9/s332/x.jpg");
  });
});

describe("IMDb dataset parser", () => {
  it("keeps only wanted ids", async () => {
    async function* lines() {
      yield "tconst\taverageRating\tnumVotes";
      yield "tt0000001\t5.7\t2100";
      yield "tt1160419\t8.0\t900000";
    }
    const m = await parseRatingsTsv(lines(), new Set(["tt1160419"]));
    expect(m.size).toBe(1);
    expect(m.get("tt1160419")).toEqual({ rating: 8, votes: 900000 });
  });
});

import { formatWhen, formatDuration } from "@/lib/sync-status";
describe("sync time formatting (Europe/Berlin)", () => {
  const B = "Europe/Berlin";
  const now = new Date("2026-12-13T15:00:00Z"); // 16:00 in Berlin
  it("today / yesterday / date", () => {
    expect(formatWhen("2026-12-13T03:38:00Z", now, B)).toBe("today, 04:38");
    expect(formatWhen("2026-12-12T03:38:00Z", now, B)).toBe("yesterday, 04:38");
    expect(formatWhen("2026-12-01T03:38:00Z", now, B)).toBe("1 Dec, 04:38");
    expect(formatWhen("2025-12-01T03:38:00Z", now, B)).toBe("1 Dec 2025, 04:38");
  });
  it("durations", () => {
    expect(formatDuration("2026-12-13T15:06:00Z", "2026-12-13T15:14:16Z")).toBe("8 min");
    expect(formatDuration("2026-12-13T15:06:00Z", "2026-12-13T15:06:40Z")).toBe("40 s");
  });
});

import { JustWatchClient } from "@/lib/sync/justwatch";
describe("COUNTRY=US", () => {
  it("asks JustWatch for the US catalog in English and reads US ratings", async () => {
    let vars: Record<string, unknown> = {};
    const fetcher = async (_u: string, init: RequestInit) => {
      vars = JSON.parse(String(init.body)).variables;
      return new Response(
        JSON.stringify({
          data: {
            popularTitles: {
              edges: [
                {
                  node: {
                    id: "tm9",
                    objectType: "MOVIE",
                    content: { title: "Heat", ageCertification: "R", scoring: {} },
                    local: { title: "Heat" },
                    offers: [{ monetizationType: "FLATRATE", package: { shortName: "nfx" }, standardWebURL: "https://www.netflix.com/title/9" }],
                  },
                },
              ],
            },
          },
        }),
        { status: 200 },
      );
    };
    const jw = new JustWatchClient("US", fetcher, 0);
    const page = await jw.popularPage({ packages: ["nfx"], objectType: "MOVIE", offset: 0, packageMap: new Map([["nfx", "netflix"]]) });
    expect(vars.country).toBe("US");
    expect(vars.language).toBe("en");
    expect(page.titles[0].age).toEqual({ min: 17, label: "R" });
  });
});
