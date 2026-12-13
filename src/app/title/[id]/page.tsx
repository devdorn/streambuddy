import Link from "next/link";
import { notFound } from "next/navigation";
import { getTitle, hiddenByRules } from "@/lib/catalog";
import { providerByKey } from "@/lib/providers";
import { Poster } from "@/components/Poster";
import { Rating } from "@/components/Stars";
import { StatusButtons } from "@/components/StatusButtons";
import { metaLine } from "@/components/TitleCard";
import { AgeBadge } from "@/components/AgeBadge";
import { localLanguage, ratingSystem } from "@/lib/locale";

export const dynamic = "force-dynamic";

const regions = new Intl.DisplayNames(["en"], { type: "region" });
function countryName(code: string) {
  try {
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
}

export default async function TitlePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n)) notFound();
  const t = await getTitle(n);
  if (!t) notFound();
  const ruleHidden = await hiddenByRules(n);
  const english = t.title_en && t.title_en !== t.original_title ? t.title_en : null;
  const local = t.title_local && t.title_local !== t.original_title && t.title_local !== t.title_en ? t.title_local : null;

  return (
    <article className="grid gap-8 md:grid-cols-[minmax(200px,320px)_1fr] md:gap-12">
      <div>
        <Poster path={t.poster_path} title={t.original_title} large />
      </div>

      <div className="flex max-w-3xl flex-col gap-6">
        <div>
          <Link href="/" className="text-sm text-mute hover:text-paper">
            Back to catalog
          </Link>
          <h1 className="billing mt-3 text-4xl font-bold leading-[1.05] text-paper sm:text-5xl">{t.original_title}</h1>
          {(english || local) && (
            <p className="mt-2 text-mute">
              {english && <span>{english}</span>}
              {english && local && <span className="mx-2" aria-hidden="true">/</span>}
              {local && <span lang={localLanguage()}>{local}</span>}
            </p>
          )}
          <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-mute tabular">
            <AgeBadge age={t.age_rating} label={t.age_label} system={ratingSystem()} size="md" />
            <span>{t.type === "tv" ? "Series" : "Movie"}</span>
            {metaLine(t).map((m) => (
              <span key={m}>{m}</span>
            ))}
          </p>
        </div>

        <div className="flex flex-col gap-2 rounded-lg border border-line p-4 sm:flex-row sm:gap-10">
          <Rating source="imdb" value={t.imdb_rating} size={22} />
          <Rating source="rt" value={t.rt_score} size={22} />
        </div>

        <section aria-label="Watch">
          {t.providers.length ? (
            <div className="flex flex-wrap gap-3">
              {t.providers.map((key) => {
                const p = providerByKey(key);
                if (!p) return null;
                return (
                  <a
                    key={key}
                    href={`/go/${t.id}/${key}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2.5 rounded-lg bg-paper px-4 py-2.5 font-semibold text-night hover:bg-white"
                  >
                    <span className="h-3 w-3 rounded-full" style={{ background: p.color }} aria-hidden="true" />
                    Open in {p.name}
                  </a>
                );
              })}
            </div>
          ) : (
            <p className="text-mute">Currently not included in any of your subscriptions.</p>
          )}
        </section>

        <StatusButtons
          titleId={t.id}
          variant="labeled"
          state={{ favorite: t.favorite, watchlist: t.watchlist, watched: t.watched, hidden: t.hidden }}
        />
        {ruleHidden && !t.hidden && (
          <p className="text-sm text-warn">
            One of your{" "}
            <Link href="/settings" className="underline underline-offset-4">
              hide rules
            </Link>{" "}
            matches this title, so it doesn&apos;t show up in the catalog.
          </p>
        )}

        {t.overview_en && <p className="max-w-prose text-[1.05rem] leading-relaxed text-paper/90">{t.overview_en}</p>}

        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          {t.genres.length > 0 && (
            <>
              <dt className="text-mute">Genres</dt>
              <dd>
                {t.genres.map((g, i) => (
                  <span key={g}>
                    {i > 0 && ", "}
                    <Link className="hover:text-lamp" href={`/?genres=${encodeURIComponent(g)}`}>
                      {g}
                    </Link>
                  </span>
                ))}
              </dd>
            </>
          )}
          {t.production_countries.length > 0 && (
            <>
              <dt className="text-mute">Country</dt>
              <dd>{t.production_countries.map(countryName).join(", ")}</dd>
            </>
          )}
          {t.directors.length > 0 && (
            <>
              <dt className="text-mute">{t.type === "tv" ? "Created by" : "Directed by"}</dt>
              <dd>{t.directors.join(", ")}</dd>
            </>
          )}
          {t.cast.length > 0 && (
            <>
              <dt className="text-mute">Starring</dt>
              <dd>{t.cast.join(", ")}</dd>
            </>
          )}
          {(t.imdb_id || t.jw_path) && (
            <>
              <dt className="text-mute">Links</dt>
              <dd className="flex flex-wrap gap-x-4">
                {t.imdb_id && (
                  <a className="hover:text-lamp" href={`https://www.imdb.com/title/${t.imdb_id}/`} target="_blank" rel="noopener noreferrer">
                    IMDb page
                  </a>
                )}
                {t.jw_path && (
                  <a className="hover:text-lamp" href={`https://www.justwatch.com${t.jw_path}`} target="_blank" rel="noopener noreferrer">
                    JustWatch
                  </a>
                )}
                <a
                  className="hover:text-lamp"
                  href={`https://www.rottentomatoes.com/search?search=${encodeURIComponent(t.title_en || t.original_title)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Rotten Tomatoes
                </a>
              </dd>
            </>
          )}
        </dl>
      </div>
    </article>
  );
}
