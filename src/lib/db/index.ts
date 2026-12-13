import { drizzle } from "drizzle-orm/postgres-js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import type { SQL } from "drizzle-orm";
import * as schema from "./schema";

export type DB = PostgresJsDatabase<typeof schema>;

type Holder = { db?: DB; ready?: Promise<DB>; kind?: "postgres" | "pglite" };
const g = globalThis as unknown as { __streambuddy?: Holder };
const holder: Holder = (g.__streambuddy ??= {});

/**
 * DATABASE_URL=postgres://...   → PostgreSQL (production, Docker)
 * DATABASE_URL=pglite://./.data → embedded PGlite (local dev / tests, no server needed)
 */
export function getDb(): Promise<DB> {
  if (holder.ready) return holder.ready;
  const url = process.env.DATABASE_URL ?? "pglite://./.data/pglite";
  holder.ready = (async () => {
    if (url.startsWith("pglite://")) {
      const dir = url.slice("pglite://".length);
      const { PGlite } = await import("@electric-sql/pglite");
      const { drizzle: drizzlePglite } = await import("drizzle-orm/pglite");
      const client = dir === "memory" ? new PGlite() : new PGlite(dir);
      holder.kind = "pglite";
      holder.db = drizzlePglite(client, { schema }) as unknown as DB;
    } else {
      const client = postgres(url, { max: 10, onnotice: () => {} });
      holder.kind = "postgres";
      holder.db = drizzle(client, { schema });
    }
    return holder.db;
  })();
  return holder.ready;
}

export function dbKind() {
  return holder.kind;
}

/** Normalises db.execute() results across drivers (postgres-js returns an array, PGlite {rows}). */
export async function query<T = Record<string, unknown>>(db: DB, q: SQL): Promise<T[]> {
  const res = (await db.execute(q)) as unknown;
  if (Array.isArray(res)) return res as T[];
  return ((res as { rows?: T[] }).rows ?? []) as T[];
}

/** For tests: drop the cached connection. */
export function resetDbForTests() {
  holder.db = undefined;
  holder.ready = undefined;
  holder.kind = undefined;
}

export { schema };
