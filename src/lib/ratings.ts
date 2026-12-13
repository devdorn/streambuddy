/** Unified 5-star scale (half-star steps) for both rating sources. */

export function roundHalf(x: number): number {
  return Math.round(x * 2) / 2;
}

/** IMDb 0–10 → 0–5 stars. */
export function imdbToStars(rating: number | null | undefined): number | null {
  if (rating == null || Number.isNaN(rating)) return null;
  return Math.min(5, Math.max(0, roundHalf(rating / 2)));
}

/** Rotten Tomatoes Tomatometer 0–100 % → 0–5 stars. */
export function rtToStars(score: number | null | undefined): number | null {
  if (score == null || Number.isNaN(score)) return null;
  return Math.min(5, Math.max(0, roundHalf(score / 20)));
}

export function formatImdb(rating: number | null | undefined): string | null {
  return rating == null ? null : rating.toFixed(1);
}

export function formatRt(score: number | null | undefined): string | null {
  return score == null ? null : `${Math.round(score)}%`;
}

/** Parses OMDb's "82%" style value. */
export function parsePercent(v: string | undefined | null): number | null {
  if (!v) return null;
  const m = /^(\d{1,3})%$/.exec(v.trim());
  return m ? Math.min(100, Number(m[1])) : null;
}
