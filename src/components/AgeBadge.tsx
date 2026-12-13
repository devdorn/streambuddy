/**
 * Age rating badge. Colours follow the German FSK (0 white, 6 yellow, 12 green, 16 blue, 18 red)
 * and are used for every country by minimum age, so the same colour means the same age group.
 */
const STYLE: Record<string, { bg: string; fg: string }> = {
  "0": { bg: "#FFFFFF", fg: "#141a2a" },
  "6": { bg: "#FFE500", fg: "#141a2a" },
  "12": { bg: "#00A650", fg: "#FFFFFF" },
  "16": { bg: "#0095DA", fg: "#FFFFFF" },
  "18": { bg: "#E30613", fg: "#FFFFFF" },
};

function bucket(min: number) {
  return min <= 5 ? "0" : min <= 11 ? "6" : min <= 15 ? "12" : min <= 17 ? "16" : "18";
}

export function AgeBadge({
  age,
  label,
  system = "FSK",
  size = "sm",
}: {
  age: number | null;
  /** Local label, e.g. "16" or "PG-13"; defaults to the number. */
  label?: string | null;
  /** Rating system for the tooltip, e.g. "FSK", "MPA/TV", "BBFC". */
  system?: string;
  size?: "sm" | "md";
}) {
  if (age == null) return null;
  const s = STYLE[bucket(age)];
  const text = label || String(age);
  const dim = size === "md" ? "h-7 min-w-7 text-sm" : "h-5 min-w-5 text-[11px]";
  const desc = age === 0 ? `${system} ${text}: suitable for all ages` : `${system} ${text}: from age ${age}`;
  return (
    <span
      className={`inline-grid shrink-0 place-items-center rounded px-1 font-bold leading-none tabular ${dim}`}
      style={{ background: s.bg, color: s.fg }}
      title={desc}
      aria-label={`Rated ${desc}`}
    >
      {text}
    </span>
  );
}
