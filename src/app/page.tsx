import Link from "next/link";
import { Suspense } from "react";
import { browse, listGenres, parseFilters, PAGE_SIZE } from "@/lib/catalog";
import { Filters, SearchBox } from "@/components/Filters";
import { TitleCard } from "@/components/TitleCard";
import { formatWhen, syncState, type SyncState } from "@/lib/sync-status";
import { country, ratingSystem } from "@/lib/locale";

export const dynamic = "force-dynamic";

const HEADINGS: Record<string, string> = {
  all: "Everything on your services",
  unwatched: "Not watched yet",
  favorites: "Your favorites",
  watchlist: "Your watchlist",
  watched: "Watched",
  hidden: "Hidden titles",
};

export default async function BrowsePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const f = parseFilters(sp);
  const [{ items, total }, genres, sync] = await Promise.all([browse(f), listGenres(), syncState()]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const pageHref = (p: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && k !== "page") q.set(k, v);
    if (p > 1) q.set("page", String(p));
    return `/?${q.toString()}`;
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
      <aside className="min-w-0 lg:sticky lg:top-24 lg:-mx-2 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:overflow-x-hidden lg:px-2 lg:py-1">
        <Suspense>
          <Filters genres={genres} ratingSystem={ratingSystem()} fskLabels={country() === "DE" || country() === "AT"} />
        </Suspense>
      </aside>

      <section aria-labelledby="results-heading" className="min-w-0">
        <div className="mb-6 flex flex-col gap-4">
          <Suspense>
            <SearchBox />
          </Suspense>
          <div className="flex items-baseline justify-between gap-4">
            <h1 id="results-heading" className="billing text-2xl font-semibold text-paper sm:text-4xl">
              {f.q ? `Results for “${f.q}”` : HEADINGS[f.status]}
            </h1>
            <div className="flex shrink-0 flex-col items-end gap-0.5 text-right text-sm text-mute tabular">
              <p>
                {total.toLocaleString("en-US")} {total === 1 ? "title" : "titles"}
              </p>
              <SyncLine state={sync} />
            </div>
          </div>
        </div>

        {items.length === 0 ? (
          <EmptyState status={f.status} filtered={Object.keys(sp).length > 0} />
        ) : (
          <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
            {items.map((t) => (
              <li key={t.id} className="flex">
                <TitleCard t={t} ratingSystem={ratingSystem()} />
              </li>
            ))}
          </ul>
        )}

        {pages > 1 && (
          <nav className="mt-10 flex items-center justify-center gap-4 text-sm" aria-label="Pages">
            {f.page > 1 ? (
              <Link href={pageHref(f.page - 1)} className="rounded-lg border border-line px-4 py-2 hover:border-mute">
                Previous page
              </Link>
            ) : (
              <span className="px-4 py-2 text-mute/50">Previous page</span>
            )}
            <span className="text-mute tabular">
              Page {f.page} of {pages}
            </span>
            {f.page < pages ? (
              <Link href={pageHref(f.page + 1)} className="rounded-lg border border-line px-4 py-2 hover:border-mute">
                Next page
              </Link>
            ) : (
              <span className="px-4 py-2 text-mute/50">Next page</span>
            )}
          </nav>
        )}
      </section>
    </div>
  );
}

function SyncLine({ state }: { state: SyncState }) {
  const cls = "text-xs hover:text-paper";
  switch (state.kind) {
    case "never":
      return null;
    case "running":
      return (
        <Link href="/settings" className={`${cls} text-lamp`}>
          Updating now
        </Link>
      );
    case "failed":
      return (
        <Link href="/settings" className={`${cls} text-warn`} title="Open Settings to see the error">
          Update failed {formatWhen(state.at)}
          {state.lastOk ? `, data from ${formatWhen(state.lastOk)}` : ""}
        </Link>
      );
    case "ok":
      return (
        <Link href="/settings" className={cls}>
          Updated {formatWhen(state.at)}
        </Link>
      );
  }
}

function EmptyState({ status, filtered }: { status: string; filtered: boolean }) {
  if (!filtered)
    return (
      <div className="max-w-prose rounded-lg border border-line p-6 text-mute">
        <p className="text-paper">The catalog is empty.</p>
        <p className="mt-2">
          The first sync loads all titles from your four services. Start it under{" "}
          <Link className="text-lamp underline underline-offset-4" href="/settings">
            Settings
          </Link>{" "}
          if it hasn&apos;t run yet.
        </p>
      </div>
    );
  const msg: Record<string, string> = {
    favorites: "No favorites yet. Use the heart on any title to add it here.",
    watchlist: "Your watchlist is empty. Use the bookmark on any title to save it for later.",
    watched: "Nothing marked as watched yet.",
    hidden: "You haven't hidden any titles.",
  };
  return (
    <p className="max-w-prose rounded-lg border border-line p-6 text-mute">
      {msg[status] ?? "No titles match these filters. Loosen a filter or turn off your hide rules to see more."}
    </p>
  );
}
