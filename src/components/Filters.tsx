"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { PROVIDERS } from "@/lib/providers";
import { AgeBadge } from "./AgeBadge";
import { AGE_BUCKETS } from "@/lib/locale";

function useQueryUpdater() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v == null || v === "") next.delete(k);
      else next.set(k, v);
    }
    if (!("page" in changes)) next.delete("page");
    start(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  };
  return { params, update, pending };
}

export function SearchBox() {
  const { params, update, pending } = useQueryUpdater();
  const [value, setValue] = useState(params.get("q") ?? "");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div className="relative w-full">
      <label htmlFor="q" className="sr-only">
        Search titles, directors and cast
      </label>
      <input
        id="q"
        type="search"
        value={value}
        placeholder="Search titles, directors, cast"
        autoComplete="off"
        onChange={(e) => {
          const v = e.target.value;
          setValue(v);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => update({ q: v.trim() || null }), 300);
        }}
        className="field h-11 pr-10 text-base"
      />
      {pending && (
        <span className="absolute right-3 top-1/2 h-3 w-3 -translate-y-1/2 animate-pulse rounded-full bg-lamp" aria-hidden="true" />
      )}
    </div>
  );
}

const STATUS = [
  ["all", "Everything"],
  ["unwatched", "Not watched yet"],
  ["favorites", "Favorites"],
  ["watchlist", "Watchlist"],
  ["watched", "Watched"],
  ["hidden", "Hidden titles"],
] as const;

const SORT = [
  ["best", "Best rated"],
  ["popularity", "Trending now"],
  ["imdb", "IMDb rating"],
  ["rt", "Rotten Tomatoes"],
  ["year", "Newest first"],
  ["added", "Recently added"],
  ["title", "Title A–Z"],
] as const;

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-sm font-semibold text-paper">{label}</legend>
      {children}
    </fieldset>
  );
}

export function Filters({
  genres,
  ratingSystem = "FSK",
  fskLabels = true,
}: {
  genres: string[];
  ratingSystem?: string;
  /** DE/AT: show the FSK numbers; elsewhere the generic age groups. */
  fskLabels?: boolean;
}) {
  const { params, update } = useQueryUpdater();
  const [open, setOpen] = useState(false);
  const list = (k: string) => (params.get(k) ?? "").split(",").filter(Boolean);
  const toggleIn = (k: string, v: string) => {
    const cur = new Set(list(k));
    if (cur.has(v)) cur.delete(v);
    else cur.add(v);
    update({ [k]: [...cur].join(",") || null });
  };
  const type = params.get("type") ?? "";
  const providers = list("providers");
  const selGenres = list("genres");
  const selAges = list("age");
  const active =
    [...params.keys()].filter((k) => !["q", "page", "sort"].includes(k)).length;

  return (
    <div>
      <button
        type="button"
        className="flex w-full items-center justify-between rounded-lg border border-line px-3 py-2 text-sm lg:hidden"
        aria-expanded={open}
        aria-controls="filter-panel"
        onClick={() => setOpen((o) => !o)}
      >
        <span>Filters{active ? ` (${active})` : ""}</span>
        <span aria-hidden="true">{open ? "Close" : "Open"}</span>
      </button>

      <div id="filter-panel" className={`${open ? "flex" : "hidden"} mt-4 flex-col gap-6 lg:mt-0 lg:flex`}>
        <Group label="Show">
          <select className="field" value={params.get("status") ?? "all"} onChange={(e) => update({ status: e.target.value === "all" ? null : e.target.value })} aria-label="Show">
            {STATUS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Group>

        <Group label="Sort by">
          <select className="field" value={params.get("sort") ?? "best"} onChange={(e) => update({ sort: e.target.value === "best" ? null : e.target.value })} aria-label="Sort by">
            {SORT.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Group>

        <Group label="Type">
          <div className="grid grid-cols-3 overflow-hidden rounded-lg border border-line text-sm">
            {[
              ["", "All"],
              ["movie", "Movies"],
              ["tv", "Series"],
            ].map(([v, l]) => (
              <button
                key={v}
                type="button"
                aria-pressed={type === v}
                onClick={() => update({ type: v || null })}
                className={`py-2 ${type === v ? "bg-dusk-2 text-paper" : "text-mute hover:text-paper"}`}
              >
                {l}
              </button>
            ))}
          </div>
        </Group>

        <Group label="Services">
          {PROVIDERS.map((p) => (
            <label key={p.key} className="flex cursor-pointer items-center gap-2.5 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--color-lamp)]"
                checked={providers.includes(p.key)}
                onChange={() => toggleIn("providers", p.key)}
              />
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} aria-hidden="true" />
              {p.name}
            </label>
          ))}
        </Group>

        <Group label="Minimum rating">
          <div className="grid grid-cols-2 gap-2 text-xs text-mute">
            <span>IMDb</span>
            <span>Rotten Tomatoes</span>
            <select className="field text-sm text-paper" aria-label="Minimum IMDb rating" value={params.get("minImdb") ?? ""} onChange={(e) => update({ minImdb: e.target.value || null })}>
              <option value="">Any</option>
              {[5, 6, 6.5, 7, 7.5, 8, 8.5].map((v) => (
                <option key={v} value={v}>
                  {v.toFixed(1)}+
                </option>
              ))}
            </select>
            <select className="field text-sm text-paper" aria-label="Minimum Rotten Tomatoes score" value={params.get("minRt") ?? ""} onChange={(e) => update({ minRt: e.target.value || null })}>
              <option value="">Any</option>
              {[50, 60, 70, 80, 90].map((v) => (
                <option key={v} value={v}>
                  {v}%+
                </option>
              ))}
            </select>
          </div>
        </Group>

        <Group label={fskLabels ? `Age rating (${ratingSystem})` : "Age rating"}>
          <div className="flex flex-wrap gap-1.5">
            {[...AGE_BUCKETS.map((b) => b.key), "none"].map((a) => {
              const on = selAges.includes(a);
              const b = AGE_BUCKETS.find((x) => x.key === a);
              return (
                <button
                  key={a}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleIn("age", a)}
                  aria-label={!b ? "Age rating unknown" : fskLabels ? `${ratingSystem} ${a}` : b.label}
                  className={`flex items-center gap-1.5 rounded-full border px-2 py-1 text-xs ${on ? "border-lamp text-lamp" : "border-line text-mute hover:text-paper"}`}
                >
                  {!b ? "Unknown" : <AgeBadge age={b.min} label={fskLabels ? a : b.label} system={ratingSystem} />}
                </button>
              );
            })}
          </div>
        </Group>

        <Group label="Year">
          <div className="grid grid-cols-2 gap-2">
            <input key={`f${params.get("yearFrom") ?? ""}`} className="field tabular" inputMode="numeric" placeholder="From" aria-label="Year from" defaultValue={params.get("yearFrom") ?? ""} onBlur={(e) => update({ yearFrom: e.target.value.trim() || null })} />
            <input key={`t${params.get("yearTo") ?? ""}`} className="field tabular" inputMode="numeric" placeholder="To" aria-label="Year to" defaultValue={params.get("yearTo") ?? ""} onBlur={(e) => update({ yearTo: e.target.value.trim() || null })} />
          </div>
        </Group>

        {genres.length > 0 && (
          <Group label="Genres">
            <div className="flex flex-wrap gap-1.5">
              {genres.map((g) => {
                const on = selGenres.includes(g);
                return (
                  <button
                    key={g}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleIn("genres", g)}
                    className={`rounded-full border px-2.5 py-1 text-xs ${on ? "border-lamp text-lamp" : "border-line text-mute hover:text-paper"}`}
                  >
                    {g}
                  </button>
                );
              })}
            </div>
          </Group>
        )}

        <label className="flex cursor-pointer items-start gap-2.5 text-sm text-mute">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-[var(--color-lamp)]"
            checked={params.get("rules") !== "off"}
            onChange={(e) => update({ rules: e.target.checked ? null : "off" })}
          />
          <span>Apply my hide rules</span>
        </label>

        {active > 0 && (
          <button
            type="button"
            className="self-start text-sm text-lamp underline-offset-4 hover:underline"
            onClick={() => {
              const q = params.get("q");
              update({ status: null, type: null, providers: null, genres: null, age: null, minImdb: null, minRt: null, yearFrom: null, yearTo: null, rules: null, q });
            }}
          >
            Reset filters
          </button>
        )}
      </div>
    </div>
  );
}
