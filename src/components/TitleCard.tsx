import Link from "next/link";
import type { TitleRow } from "@/lib/catalog";
import { providerByKey } from "@/lib/providers";
import { Rating } from "./Stars";
import { StatusButtons } from "./StatusButtons";
import { Poster } from "./Poster";
import { AgeBadge } from "./AgeBadge";

export function metaLine(t: Pick<TitleRow, "type" | "year" | "runtime_min" | "seasons">): string[] {
  const parts: string[] = [];
  if (t.year) parts.push(String(t.year));
  if (t.type === "tv") parts.push(t.seasons ? `${t.seasons} ${t.seasons === 1 ? "season" : "seasons"}` : "Series");
  else if (t.runtime_min)
    parts.push(t.runtime_min < 60 ? `${t.runtime_min}m` : `${Math.floor(t.runtime_min / 60)}h ${String(t.runtime_min % 60).padStart(2, "0")}m`);
  else parts.push("Movie");
  return parts;
}

export function ProviderChips({ titleId, providers }: { titleId: number; providers: string[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {providers.map((key) => {
        const p = providerByKey(key);
        if (!p) return null;
        return (
          <a
            key={key}
            href={`/go/${titleId}/${key}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-xs text-paper hover:border-mute"
            title={`Open in ${p.name}`}
          >
            <span className="h-2 w-2 rounded-full" style={{ background: p.color }} aria-hidden="true" />
            {p.name}
          </a>
        );
      })}
    </div>
  );
}

export function TitleCard({ t, ratingSystem = "FSK" }: { t: TitleRow; ratingSystem?: string }) {
  const shownTitle = t.original_title;
  const secondary = t.title_en && t.title_en !== t.original_title ? t.title_en : null;
  return (
    <article className="group flex w-full min-w-0 flex-col">
      <Link href={`/title/${t.id}`} className="block">
        <Poster path={t.poster_path} title={shownTitle} />
      </Link>
      <div className="mt-2.5 flex flex-1 flex-col gap-1.5">
        <Link href={`/title/${t.id}`} className="block">
          <h2 className="billing text-[1.15rem] font-semibold leading-tight text-paper group-hover:text-lamp">
            {shownTitle}
          </h2>
          {secondary && <p className="truncate text-xs text-mute">{secondary}</p>}
        </Link>
        <p className="flex items-center gap-3 text-xs text-mute tabular">
          <AgeBadge age={t.age_rating} label={t.age_label} system={ratingSystem} />
          {metaLine(t).map((m) => (
            <span key={m}>{m}</span>
          ))}
        </p>
        <div className="flex flex-col gap-0.5">
          <Rating source="imdb" value={t.imdb_rating} />
          <Rating source="rt" value={t.rt_score} />
        </div>
        <div className="mt-auto flex flex-col gap-2 pt-1">
          <ProviderChips titleId={t.id} providers={t.providers} />
          <div className="-ml-2">
            <StatusButtons
              titleId={t.id}
              state={{ favorite: t.favorite, watchlist: t.watchlist, watched: t.watched, hidden: t.hidden }}
            />
          </div>
        </div>
      </div>
    </article>
  );
}
