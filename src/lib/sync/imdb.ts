import { createGunzip } from "node:zlib";
import { Readable } from "node:stream";
import { createInterface } from "node:readline";
import { fetchWithRetry } from "../http";

/**
 * IMDb's official non-commercial dataset (updated daily, free for personal use):
 * https://datasets.imdbws.com/title.ratings.tsv.gz  — columns: tconst, averageRating, numVotes
 */
export const IMDB_RATINGS_URL = "https://datasets.imdbws.com/title.ratings.tsv.gz";

export interface ImdbRating {
  rating: number;
  votes: number;
}

/** Parses the TSV lines; only keeps ids in `wanted` to keep memory small. */
export async function parseRatingsTsv(
  lines: AsyncIterable<string>,
  wanted: Set<string>,
): Promise<Map<string, ImdbRating>> {
  const out = new Map<string, ImdbRating>();
  let header = true;
  for await (const line of lines) {
    if (header) {
      header = false;
      if (line.startsWith("tconst")) continue;
    }
    const tab = line.indexOf("\t");
    if (tab < 0) continue;
    const id = line.slice(0, tab);
    if (!wanted.has(id)) continue;
    const [, r, v] = line.split("\t");
    const rating = Number(r);
    const votes = Number(v);
    if (Number.isFinite(rating)) out.set(id, { rating, votes: Number.isFinite(votes) ? votes : 0 });
  }
  return out;
}

export async function downloadImdbRatings(
  wanted: Set<string>,
  url = process.env.IMDB_RATINGS_URL || IMDB_RATINGS_URL,
): Promise<Map<string, ImdbRating>> {
  const res = await fetchWithRetry(url, {}, { timeoutMs: 120000 });
  if (!res.ok || !res.body) throw new Error(`IMDb dataset → HTTP ${res.status}`);
  const stream = Readable.fromWeb(res.body as unknown as import("node:stream/web").ReadableStream).pipe(createGunzip());
  const rl = createInterface({ input: stream, crlfDelay: Infinity });
  return parseRatingsTsv(rl, wanted);
}
