/**
 * Background worker (own container): migrates the DB, runs the daily sync on a schedule
 * and picks up "Sync now" requests from the UI.
 */
import { desc, eq, inArray } from "drizzle-orm";
import { migrateDb } from "./lib/db/migrate";
import { syncRuns } from "./lib/db/schema";
import { runSync } from "./lib/sync/run";

const SYNC_TIME = (process.env.SYNC_TIME || "04:30").trim(); // daily, local time (HH:MM)
const TZ = process.env.TZ || "Europe/Berlin";
let busy = false;

/** Local "YYYY-MM-DD" and "HH:MM" in the configured time zone. */
export function localNow(d = new Date(), tz = TZ) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return { day: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

async function main() {
  const db = await migrateDb();
  // Runs left "running" by a crash/restart are marked failed.
  await db
    .update(syncRuns)
    .set({ status: "failed", error: "worker restarted", finishedAt: new Date() })
    .where(eq(syncRuns.status, "running"));

  const go = async (trigger: string, runId?: number) => {
    if (busy) return;
    busy = true;
    try {
      await runSync({ trigger, runId });
    } catch (err) {
      console.error("[worker] sync crashed", err);
    } finally {
      busy = false;
    }
  };

  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(SYNC_TIME)) throw new Error(`SYNC_TIME must be HH:MM, got "${SYNC_TIME}"`);
  // If the worker starts after today's slot, the next scheduled run is tomorrow.
  const start = localNow();
  let lastScheduledDay = start.time >= SYNC_TIME ? start.day : "";
  setInterval(() => {
    const now = localNow();
    if (now.time >= SYNC_TIME && lastScheduledDay !== now.day) {
      lastScheduledDay = now.day;
      void go("schedule");
    }
  }, 30000);
  console.log(`[worker] daily sync at ${SYNC_TIME} (${TZ})`);

  // Poll for manual requests from the UI.
  setInterval(async () => {
    if (busy) return;
    const [req] = await db.select().from(syncRuns).where(eq(syncRuns.status, "requested")).orderBy(syncRuns.id).limit(1);
    if (req) await go("manual", req.id);
  }, 15000);

  // First start: no successful catalog yet → sync immediately.
  const [last] = await db
    .select()
    .from(syncRuns)
    .where(inArray(syncRuns.status, ["success", "partial"]))
    .orderBy(desc(syncRuns.id))
    .limit(1);
  if (!last && process.env.SYNC_ON_FIRST_START !== "false") {
    console.log("[worker] no catalog yet – starting first sync now");
    void go("first-start");
  }
}

main().catch((err) => {
  console.error("[worker] fatal", err);
  process.exit(1);
});
