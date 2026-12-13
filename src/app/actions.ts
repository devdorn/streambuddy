"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { hideRules, profiles, syncRuns, userTitleState } from "@/lib/db/schema";
import { PROFILE_ID } from "@/lib/catalog";

export type StateField = "favorite" | "hidden" | "watchlist" | "watched";
const FIELDS: StateField[] = ["favorite", "hidden", "watchlist", "watched"];

export async function setTitleState(titleId: number, field: StateField, value: boolean) {
  if (!FIELDS.includes(field) || !Number.isInteger(titleId)) throw new Error("invalid input");
  const db = await getDb();
  const now = new Date();
  await db
    .insert(userTitleState)
    .values({ profileId: PROFILE_ID, titleId, [field]: value, updatedAt: now })
    .onConflictDoUpdate({
      target: [userTitleState.profileId, userTitleState.titleId],
      set: { [field]: value, updatedAt: now },
    });
  revalidatePath("/", "layout");
}

const RULE_KINDS = ["genre", "genre_combo", "genre_country", "min_imdb", "min_rt", "keyword", "person"] as const;
type RuleKind = (typeof RULE_KINDS)[number];

export async function addRule(formData: FormData) {
  const kind = String(formData.get("kind")) as RuleKind;
  let value = String(formData.get("value") ?? "").trim();
  if (kind === "genre_combo") {
    const a = String(formData.get("genre_a") ?? "").trim();
    const b = String(formData.get("genre_b") ?? "").trim();
    if (!a || !b || a === b) return;
    value = [a, b].sort().join("+");
  }
  if (kind === "genre_country") {
    const g = String(formData.get("genre") ?? "").trim();
    const countries = String(formData.get("countries") ?? "")
      .toUpperCase()
      .split(/[\s,;]+/)
      .filter((c) => /^[A-Z]{2}$/.test(c));
    if (!g || !countries.length) return;
    value = `${g}|${[...new Set(countries)].join(",")}`;
  }
  if (!RULE_KINDS.includes(kind) || !value) return;
  const db = await getDb();
  if (kind === "min_imdb" || kind === "min_rt") {
    const n = Number(value.replace(",", "."));
    const max = kind === "min_imdb" ? 10 : 100;
    if (!Number.isFinite(n) || n < 0 || n > max) return;
    value = String(n);
    // Only one minimum per source.
    await db.delete(hideRules).where(and(eq(hideRules.profileId, PROFILE_ID), eq(hideRules.kind, kind)));
  } else {
    const exists = await db
      .select({ id: hideRules.id })
      .from(hideRules)
      .where(and(eq(hideRules.profileId, PROFILE_ID), eq(hideRules.kind, kind), sql`lower(${hideRules.value}) = lower(${value})`));
    if (exists.length) return;
  }
  await db.insert(hideRules).values({ profileId: PROFILE_ID, kind, value: value.slice(0, 100) });
  revalidatePath("/", "layout");
}

export async function deleteRule(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id)) return;
  const db = await getDb();
  await db.delete(hideRules).where(and(eq(hideRules.id, id), eq(hideRules.profileId, PROFILE_ID)));
  revalidatePath("/", "layout");
}

export async function setUnratedPasses(formData: FormData) {
  const db = await getDb();
  await db
    .update(profiles)
    .set({ unratedPassesMinRating: formData.get("value") === "keep" })
    .where(eq(profiles.id, PROFILE_ID));
  revalidatePath("/", "layout");
}

export async function requestSync() {
  const db = await getDb();
  const pending = await db
    .select({ id: syncRuns.id })
    .from(syncRuns)
    .where(sql`${syncRuns.status} in ('requested','running')`);
  if (!pending.length) await db.insert(syncRuns).values({ status: "requested", trigger: "manual" });
  revalidatePath("/settings");
}
