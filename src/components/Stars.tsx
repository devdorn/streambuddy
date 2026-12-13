import { formatImdb, formatRt, imdbToStars, rtToStars } from "@/lib/ratings";

function StarRow({ value, size }: { value: number; size: number }) {
  return (
    <span className="inline-flex" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i)); // 0, 0.5 or 1
        const id = `h${i}-${size}-${fill}`;
        return (
          <svg key={i} width={size} height={size} viewBox="0 0 20 20" className="shrink-0">
            <defs>
              <linearGradient id={id}>
                <stop offset={`${fill * 100}%`} stopColor="var(--color-lamp)" />
                <stop offset={`${fill * 100}%`} stopColor="var(--color-lamp-dim)" />
              </linearGradient>
            </defs>
            <path
              d="M10 1.6l2.6 5.4 5.9.8-4.3 4.1 1 5.9L10 15l-5.2 2.8 1-5.9L1.5 7.8l5.9-.8z"
              fill={`url(#${id})`}
            />
          </svg>
        );
      })}
    </span>
  );
}

export function Rating({
  source,
  value,
  size = 14,
}: {
  source: "imdb" | "rt";
  value: number | null;
  size?: number;
}) {
  const stars = source === "imdb" ? imdbToStars(value) : rtToStars(value);
  const raw = source === "imdb" ? formatImdb(value) : formatRt(value);
  const label = source === "imdb" ? "IMDb" : "RT";
  const full = source === "imdb" ? "IMDb rating" : "Rotten Tomatoes Tomatometer";
  return (
    <div
      className="flex items-center gap-2 tabular"
      title={raw ? `${full}: ${raw}` : `${full}: no rating`}
    >
      <span className="w-9 shrink-0 text-xs font-semibold text-mute">{label}</span>
      {stars == null ? (
        <span className="text-xs text-mute">No rating</span>
      ) : (
        <>
          <StarRow value={stars} size={size} />
          <span className="text-sm text-paper" aria-label={`${full} ${raw}`}>
            {raw}
          </span>
        </>
      )}
    </div>
  );
}
