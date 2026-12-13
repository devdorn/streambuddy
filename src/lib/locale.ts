/**
 * Country settings. COUNTRY (ISO 3166-1 alpha-2, default DE) selects the JustWatch catalog,
 * the language of the local title and how age ratings are read.
 */

export function country(): string {
  const c = (process.env.COUNTRY || "DE").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) ? c : "DE";
}

const LANGUAGES: Record<string, string> = {
  DE: "de", AT: "de", CH: "de", LI: "de", LU: "de",
  US: "en", GB: "en", IE: "en", CA: "en", AU: "en", NZ: "en", ZA: "en", IN: "en",
  FR: "fr", BE: "fr", ES: "es", MX: "es", AR: "es", CO: "es", CL: "es",
  IT: "it", NL: "nl", PT: "pt", BR: "pt", PL: "pl", CZ: "cs", SE: "sv", NO: "no", DK: "da", FI: "fi",
  TR: "tr", JP: "ja", KR: "ko", GR: "el", HU: "hu", RO: "ro",
};

/** Language of the "local title" (CONTENT_LANGUAGE overrides). */
export function localLanguage(c = country()): string {
  const l = process.env.CONTENT_LANGUAGE?.trim().toLowerCase();
  return l && /^[a-z]{2}$/.test(l) ? l : (LANGUAGES[c] ?? "en");
}

export function countryName(c = country()): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(c) ?? c;
  } catch {
    return c;
  }
}

/* ------------------------------------------------------------------ age ratings */

export interface AgeRating {
  /** Minimum age used for filtering. */
  min: number;
  /** As shown locally: "16", "PG-13", "TV-MA", "12A" … */
  label: string;
}

const US: Record<string, number> = {
  G: 0, PG: 6, "PG-13": 13, R: 17, "NC-17": 18,
  "TV-Y": 0, "TV-Y7": 7, "TV-G": 0, "TV-PG": 8, "TV-14": 14, "TV-MA": 17,
};
const GB: Record<string, number> = { U: 0, UC: 0, PG: 8, "12": 12, "12A": 12, "15": 15, "18": 18, R18: 18 };
const FSK_STEPS = [0, 6, 12, 16, 18];

/**
 * Reads JustWatch's ageCertification for the configured country.
 * DE/AT: FSK steps only ("16", "FSK 16" → 16). US/GB: their systems. Elsewhere: the number in it.
 */
export function parseAgeRating(v: unknown, c = country()): AgeRating | null {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const raw = String(v).trim();
  if (!raw) return null;
  const upper = raw.toUpperCase().replace(/\s+/g, "");
  if (c === "US" && upper in US) return { min: US[upper], label: upper };
  if (c === "GB" && upper in GB) return { min: GB[upper], label: upper };
  const m = /(\d{1,2})/.exec(raw);
  const n = m ? Number(m[1]) : NaN;
  if (!Number.isFinite(n)) return null;
  if (c === "DE" || c === "AT") return FSK_STEPS.includes(n) ? { min: n, label: String(n) } : null;
  return n >= 0 && n <= 21 ? { min: n, label: raw.length <= 6 ? raw : String(n) } : null;
}

/**
 * Filter buckets that work for every country (they match the FSK steps exactly):
 * "0" = all ages (0–5), "6" = 6–11, "12" = 12–15, "16" = 16–17, "18" = 18+.
 */
export const AGE_BUCKETS: { key: string; min: number; max: number; label: string }[] = [
  { key: "0", min: 0, max: 5, label: "All ages" },
  { key: "6", min: 6, max: 11, label: "6+" },
  { key: "12", min: 12, max: 15, label: "12+" },
  { key: "16", min: 16, max: 17, label: "16+" },
  { key: "18", min: 18, max: 99, label: "18+" },
];

export function bucketOf(min: number): string {
  return AGE_BUCKETS.find((b) => min >= b.min && min <= b.max)?.key ?? "18";
}

/** Name of the rating system for UI labels. */
export function ratingSystem(c = country()): string {
  return c === "DE" ? "FSK" : c === "AT" ? "FSK/JMK" : c === "US" ? "MPA/TV" : c === "GB" ? "BBFC" : "Age rating";
}

/* ------------------------------------------------------------------ search fallbacks */

const AMAZON: Record<string, string> = {
  DE: "www.amazon.de", AT: "www.amazon.de", US: "www.amazon.com", GB: "www.amazon.co.uk",
  FR: "www.amazon.fr", IT: "www.amazon.it", ES: "www.amazon.es", JP: "www.amazon.co.jp",
};

export function primeSearchUrl(q: string, c = country()): string {
  const host = AMAZON[c];
  return host
    ? `https://${host}/gp/video/search?phrase=${encodeURIComponent(q)}`
    : `https://www.primevideo.com/search?phrase=${encodeURIComponent(q)}`;
}

export function appleSearchUrl(q: string, c = country()): string {
  return `https://tv.apple.com/${c.toLowerCase()}/search?term=${encodeURIComponent(q)}`;
}
