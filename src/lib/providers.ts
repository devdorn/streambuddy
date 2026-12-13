export type ProviderKey = "netflix" | "disney" | "prime" | "apple";

export interface ProviderDef {
  key: ProviderKey;
  name: string;
  /** Default JustWatch package short names for Germany (extended at sync time by name matching). */
  jwPackages: string[];
  /** Matches JustWatch's package clearName, to pick up renamed / ad-tier variants. */
  namePattern: RegExp;
  color: string;
  /** Fallback when no deep link is known: open the portal's search for the title. */
  searchUrl: (q: string) => string;
}

export const PROVIDERS: ProviderDef[] = [
  {
    key: "netflix",
    name: "Netflix",
    jwPackages: ["nfx", "nfa"],
    namePattern: /^netflix( (basic|standard) with ads)?$/i,
    color: "#E50914",
    searchUrl: (q) => `https://www.netflix.com/search?q=${encodeURIComponent(q)}`,
  },
  {
    key: "disney",
    name: "Disney+",
    jwPackages: ["dnp"],
    namePattern: /^disney( plus|\+)$/i,
    color: "#1F80E0",
    searchUrl: (q) => `https://www.disneyplus.com/search?q=${encodeURIComponent(q)}`,
  },
  {
    key: "prime",
    name: "Prime Video",
    jwPackages: ["amp"],
    namePattern: /^amazon prime video( with ads)?$/i,
    color: "#00A8E1",
    searchUrl: (q) => `https://www.amazon.de/gp/video/search?phrase=${encodeURIComponent(q)}`,
  },
  {
    key: "apple",
    name: "Apple TV",
    jwPackages: ["atp"],
    // "Apple TV+" (renamed "Apple TV" in 2025). The Apple TV *store* (rent/buy, "itu") is excluded.
    namePattern: /^apple tv( ?\+| plus)?$/i,
    color: "#A2AAAD",
    searchUrl: (q) => `https://tv.apple.com/de/search?term=${encodeURIComponent(q)}`,
  },
];

export const PROVIDER_KEYS = PROVIDERS.map((p) => p.key);

export function providerByKey(key: string): ProviderDef | undefined {
  return PROVIDERS.find((p) => p.key === key);
}

/** Which providers to sync; ENABLED_PROVIDERS=netflix,prime limits it. */
export function enabledProviders(): ProviderDef[] {
  const raw = process.env.ENABLED_PROVIDERS?.trim();
  if (!raw) return PROVIDERS;
  const keys = raw.split(",").map((s) => s.trim().toLowerCase());
  return PROVIDERS.filter((p) => keys.includes(p.key));
}
