import { desc, inArray } from "drizzle-orm";
import { getDb } from "./db";
import { syncRuns } from "./db/schema";

const defaultTz = () => process.env.TZ || "Europe/Berlin";

function dayKey(d: Date, tz: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** "today, 04:38" / "yesterday, 04:38" / "12 Dec, 04:38" (/ "12 Dec 2025, 04:38" in another year). */
export function formatWhen(d: Date | string, now = new Date(), tz = defaultTz()): string {
  const date = new Date(d);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
  const yesterday = new Date(now.getTime() - 86400000);
  if (dayKey(date, tz) === dayKey(now, tz)) return `today, ${time}`;
  if (dayKey(date, tz) === dayKey(yesterday, tz)) return `yesterday, ${time}`;
  const sameYear = dayKey(date, tz).slice(0, 4) === dayKey(now, tz).slice(0, 4);
  const day = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(date);
  return `${day}, ${time}`;
}

export function formatDuration(start: Date | string | null, end: Date | string | null): string | null {
  if (!start || !end) return null;
  const s = Math.max(0, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

export type SyncState =
  | { kind: "never" }
  | { kind: "running"; lastOk: Date | null }
  | { kind: "ok"; at: Date }
  | { kind: "failed"; at: Date; lastOk: Date | null };

/** What the catalog header shows about the data's freshness. */
export async function syncState(): Promise<SyncState> {
  const db = await getDb();
  const [latest] = await db
    .select()
    .from(syncRuns)
    .where(inArray(syncRuns.status, ["running", "requested", "success", "partial", "failed"]))
    .orderBy(desc(syncRuns.id))
    .limit(1);
  const [ok] = await db
    .select()
    .from(syncRuns)
    .where(inArray(syncRuns.status, ["success", "partial"]))
    .orderBy(desc(syncRuns.id))
    .limit(1);
  const lastOk = ok ? (ok.finishedAt ?? ok.startedAt ?? ok.requestedAt) : null;
  if (!latest) return { kind: "never" };
  if (latest.status === "running" || latest.status === "requested") return { kind: "running", lastOk };
  if (latest.status === "failed") return { kind: "failed", at: latest.finishedAt ?? latest.requestedAt, lastOk };
  return { kind: "ok", at: lastOk! };
}
