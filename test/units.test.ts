import { describe, expect, it } from "vitest";
import { imdbToStars, rtToStars, formatRt } from "@/lib/ratings";
import { mapNode, resolvePackages, absolutePoster, parseAgeRating } from "@/lib/sync/justwatch";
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
  it("parses FSK values", () => {
    expect(parseAgeRating("16")).toBe(16);
    expect(parseAgeRating("FSK 12")).toBe(12);
    expect(parseAgeRating(0)).toBe(0);
    expect(parseAgeRating("TV-MA")).toBeNull();
    expect(parseAgeRating("14")).toBeNull();
    expect(parseAgeRating(null)).toBeNull();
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
