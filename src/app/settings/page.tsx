import { desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { hideRules, profiles, syncRuns } from "@/lib/db/schema";
import { catalogStats, listGenres, PROFILE_ID } from "@/lib/catalog";
import { providerByKey } from "@/lib/providers";
import { addRule, deleteRule, requestSync, setUnratedPasses } from "../actions";
import { formatDuration, formatWhen } from "@/lib/sync-status";
import { countryName } from "@/lib/locale";

export const dynamic = "force-dynamic";

const KIND_LABEL: Record<string, string> = {
  genre: "Genre",
  genre_combo: "Genres",
  genre_country: "Genre",
  min_imdb: "IMDb below",
  min_rt: "Rotten Tomatoes below",
  keyword: "Keyword",
  person: "Person",
};

function ruleText(kind: string, value: string) {
  if (kind === "min_rt") return `${value}%`;
  if (kind === "genre_combo") return value.split("+").join(" + ");
  if (kind === "genre_country") {
    const [g, c] = value.split("|");
    return `${g} from ${c.split(",").join(", ")}`;
  }
  return value;
}

function fmt(d: Date | string | null) {
  if (!d) return "–";
  return new Date(d).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" });
}

function Section({ title, intro, children }: { title: string; intro?: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line pt-8">
      <h2 className="billing text-2xl font-semibold text-paper">{title}</h2>
      {intro && <p className="mt-1 max-w-prose text-sm text-mute">{intro}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

function RuleForm({ kind, label, children }: { kind: string; label: string; children: React.ReactNode }) {
  return (
    <form action={addRule} className="flex flex-col gap-2">
      <input type="hidden" name="kind" value={kind} />
      <label className="text-sm text-paper">{label}</label>
      <div className="flex gap-2">
        {children}
        <button className="shrink-0 rounded-lg border border-line px-3 text-sm hover:border-mute">Add rule</button>
      </div>
    </form>
  );
}

export default async function SettingsPage() {
  const db = await getDb();
  const [rules, [profile], runs, stats, genres] = await Promise.all([
    db.select().from(hideRules).where(eq(hideRules.profileId, PROFILE_ID)).orderBy(hideRules.kind, hideRules.value),
    db.select().from(profiles).where(eq(profiles.id, PROFILE_ID)),
    db.select().from(syncRuns).orderBy(desc(syncRuns.id)).limit(8),
    catalogStats(),
    listGenres(),
  ]);
  const countryCoverage = stats.titles ? Math.round(((stats.with_countries ?? 0) / stats.titles) * 100) : 0;
  const busy = runs.some((r) => r.status === "requested" || r.status === "running");
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-10">
      <h1 className="billing text-4xl font-bold text-paper">Settings</h1>

      <Section
        title="Hide rules"
        intro="Titles matching a rule disappear from the catalog on every service. Favorites and watchlist titles always stay visible."
      >
        {rules.length > 0 ? (
          <ul className="mb-6 flex flex-wrap gap-2">
            {rules.map((r) => (
              <li key={r.id} className="flex items-center gap-2 rounded-full border border-line py-1 pl-3 pr-1 text-sm">
                <span className="text-mute">{KIND_LABEL[r.kind]}</span>
                <span className="text-paper">{ruleText(r.kind, r.value)}</span>
                <form action={deleteRule}>
                  <input type="hidden" name="id" value={r.id} />
                  <button className="grid h-7 w-7 place-items-center rounded-full text-mute hover:bg-dusk-2 hover:text-warn" aria-label={`Remove rule ${KIND_LABEL[r.kind]} ${r.value}`}>
                    <svg width="12" height="12" viewBox="0 0 12 12" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                      <path d="M2 2l8 8M10 2l-8 8" />
                    </svg>
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mb-6 text-sm text-mute">No rules yet. Add your first one below.</p>
        )}

        <div className="grid gap-5 sm:grid-cols-2">
          <RuleForm kind="genre" label="Hide a genre">
            <select name="value" className="field" aria-label="Genre">
              {genres.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </RuleForm>
          <RuleForm kind="person" label="Hide titles with a person">
            <input name="value" className="field" placeholder="e.g. Adam Sandler" aria-label="Person" />
          </RuleForm>
          <RuleForm kind="keyword" label="Hide titles containing a keyword">
            <input name="value" className="field" placeholder="e.g. Christmas" aria-label="Keyword" />
          </RuleForm>
          <RuleForm kind="min_imdb" label="Hide below an IMDb rating">
            <input name="value" className="field tabular" inputMode="decimal" placeholder="e.g. 6.0" aria-label="Minimum IMDb rating" />
          </RuleForm>
          <RuleForm kind="min_rt" label="Hide below a Rotten Tomatoes score (%)">
            <input name="value" className="field tabular" inputMode="numeric" placeholder="e.g. 60" aria-label="Minimum Rotten Tomatoes score" />
          </RuleForm>
          <form action={addRule} className="flex flex-col gap-2 sm:col-span-2">
            <input type="hidden" name="kind" value="genre_combo" />
            <label className="text-sm text-paper">Hide titles that have both genres</label>
            <div className="flex flex-wrap gap-2 sm:flex-nowrap">
              <select name="genre_a" className="field" aria-label="First genre" defaultValue="Animation">
                {genres.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
              <select name="genre_b" className="field" aria-label="Second genre" defaultValue="Kids & Family">
                {genres.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
              <button className="shrink-0 rounded-lg border border-line px-3 text-sm hover:border-mute">Add rule</button>
            </div>
            <p className="text-xs text-mute">Example: Animation + Kids & Family hides children&apos;s cartoons but keeps animation for adults.</p>
          </form>
          <form action={addRule} className="flex flex-col gap-2 sm:col-span-2">
            <input type="hidden" name="kind" value="genre_country" />
            <label className="text-sm text-paper">Hide a genre from certain countries</label>
            <div className="flex flex-wrap gap-2 sm:flex-nowrap">
              <select name="genre" className="field" aria-label="Genre" defaultValue="Animation">
                {genres.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
              <input name="countries" className="field tabular" defaultValue="JP, KR, CN, TW, HK" aria-label="Country codes" />
              <button className="shrink-0 rounded-lg border border-line px-3 text-sm hover:border-mute">Add rule</button>
            </div>
            <p className="text-xs text-mute">
              Example: Animation from JP, KR, CN, TW, HK hides anime and other East Asian animation. Uses two-letter country codes.
              {countryCoverage < 50 && ` Production countries are known for ${countryCoverage}% of titles so far; the rest arrives with the next sync.`}
            </p>
          </form>
        </div>

        <form action={setUnratedPasses} className="mt-6 flex flex-col gap-2 text-sm">
          <p className="text-paper">When a title has no rating yet, a minimum-rating rule should</p>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2">
              <input type="radio" name="value" value="keep" defaultChecked={profile?.unratedPassesMinRating ?? true} className="accent-[var(--color-lamp)]" />
              keep the title visible
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="value" value="hide" defaultChecked={profile ? !profile.unratedPassesMinRating : false} className="accent-[var(--color-lamp)]" />
              hide the title
            </label>
            <button className="rounded-lg border border-line px-3 py-1.5 hover:border-mute">Save</button>
          </div>
        </form>
        <p className="mt-4 text-sm text-mute tabular">Your rules currently hide {stats.hiddenByRules.toLocaleString("en-US")} titles.</p>
      </Section>

      <Section title="Catalog" intro={`Subscription titles in ${countryName()}, refreshed every night.`}>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm tabular sm:grid-cols-[auto_1fr]">
          <dt className="text-mute">Titles</dt>
          <dd>
            {(stats.titles ?? 0).toLocaleString("en-US")} ({(stats.movies ?? 0).toLocaleString("en-US")} movies, {(stats.series ?? 0).toLocaleString("en-US")} series)
          </dd>
          {stats.perProvider.map((p) => (
            <div key={p.provider} className="contents">
              <dt className="text-mute">{providerByKey(p.provider)?.name ?? p.provider}</dt>
              <dd>{p.n.toLocaleString("en-US")}</dd>
            </div>
          ))}
          <dt className="text-mute">IMDb ratings</dt>
          <dd>{(stats.with_imdb ?? 0).toLocaleString("en-US")}</dd>
          <dt className="text-mute">Rotten Tomatoes</dt>
          <dd>{(stats.with_rt ?? 0).toLocaleString("en-US")}</dd>
          <dt className="text-mute">Production country</dt>
          <dd>{(stats.with_countries ?? 0).toLocaleString("en-US")}</dd>
        </dl>
      </Section>

      <Section title="Sync">
        <form action={requestSync} className="flex items-center gap-4">
          <button disabled={busy} className="rounded-lg bg-paper px-4 py-2 font-semibold text-night hover:bg-white disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? "Sync in progress" : "Sync now"}
          </button>
          <p className="text-sm text-mute">The worker picks up the request within 15 seconds. A full sync takes about 10 minutes.</p>
        </form>
        <ul className="mt-6 flex flex-col divide-y divide-line text-sm">
          {runs.map((r) => (
            <li key={r.id} className="flex flex-col gap-1 py-3">
              <div className="flex flex-wrap gap-x-4 gap-y-1 tabular">
                <span className={r.status === "failed" ? "text-warn" : r.status === "success" ? "text-paper" : "text-lamp"}>
                  {r.status[0].toUpperCase() + r.status.slice(1)}
                </span>
                <span className="text-mute">{fmt(r.startedAt ?? r.requestedAt)}</span>
                {r.finishedAt && r.startedAt && (
                  <span className="text-mute">
                    finished {formatWhen(r.finishedAt).replace(/^(today|yesterday), /, "")} after {formatDuration(r.startedAt, r.finishedAt)}
                  </span>
                )}
                {typeof (r.stats as { catalog?: { titles?: number } } | null)?.catalog?.titles === "number" && (
                  <span className="text-mute">
                    {(r.stats as { catalog: { titles: number } }).catalog.titles.toLocaleString("en-US")} titles
                  </span>
                )}
                <span className="text-mute">{r.trigger}</span>
              </div>
              {r.error && <pre className="whitespace-pre-wrap text-xs text-warn/90">{r.error}</pre>}
            </li>
          ))}
          {runs.length === 0 && <li className="py-3 text-mute">No sync has run yet.</li>}
        </ul>
      </Section>

      <Section title="Data sources">
        <p className="max-w-prose text-sm text-mute">
          Catalog, direct links, IMDb and Rotten Tomatoes scores come from JustWatch, without an account or key. IMDb
          ratings are refreshed nightly from IMDb&apos;s public dataset. JustWatch has no official free API, so if a
          sync fails with a JustWatch error, the data layer needs an update; your favorites, hidden titles and rules
          are not affected.
        </p>
      </Section>
    </div>
  );
}
