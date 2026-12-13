/* eslint-disable @next/next/no-img-element */
export function Poster({ path, title, large = false }: { path: string | null; title: string; large?: boolean }) {
  if (!path)
    return (
      <div className="flex aspect-[2/3] w-full items-end rounded-md border border-line bg-dusk p-3">
        <span className="billing text-lg leading-tight text-mute">{title}</span>
      </div>
    );
  // JustWatch poster URLs carry the size profile in the path (s332 in lists, s718 on detail pages).
  const src = large ? path.replace("/s332/", "/s718/") : path;
  return (
    <img
      src={src}
      alt={`Poster: ${title}`}
      loading={large ? "eager" : "lazy"}
      decoding="async"
      className="aspect-[2/3] w-full rounded-md bg-dusk object-cover"
    />
  );
}
