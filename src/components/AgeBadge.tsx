/** German FSK age rating in its official colours. */
const STYLE: Record<number, { bg: string; fg: string }> = {
  0: { bg: "#FFFFFF", fg: "#141a2a" },
  6: { bg: "#FFE500", fg: "#141a2a" },
  12: { bg: "#00A650", fg: "#FFFFFF" },
  16: { bg: "#0095DA", fg: "#FFFFFF" },
  18: { bg: "#E30613", fg: "#FFFFFF" },
};

export function AgeBadge({ age, size = "sm" }: { age: number | null; size?: "sm" | "md" }) {
  if (age == null || !STYLE[age]) return null;
  const s = STYLE[age];
  const dim = size === "md" ? "h-7 min-w-7 text-sm" : "h-5 min-w-5 text-[11px]";
  return (
    <span
      className={`inline-grid shrink-0 place-items-center rounded px-1 font-bold leading-none tabular ${dim}`}
      style={{ background: s.bg, color: s.fg }}
      title={age === 0 ? "FSK 0: no age restriction" : `FSK ${age}: from age ${age}`}
      aria-label={age === 0 ? "Rated FSK 0, no age restriction" : `Rated FSK ${age}`}
    >
      {age}
    </span>
  );
}
