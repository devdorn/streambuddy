import path from "node:path";
import { sql } from "drizzle-orm";
import { getDb, dbKind, type DB } from "./index";
import { profiles } from "./schema";

export async function migrateDb(migrationsFolder = path.resolve(process.cwd(), "drizzle")): Promise<DB> {
  const db = await getDb();
  if (dbKind() === "pglite") {
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await migrate(db as any, { migrationsFolder });
  } else {
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    await migrate(db, { migrationsFolder });
  }
  // Phase 1: exactly one default profile.
  await db
    .insert(profiles)
    .values({ id: 1, name: "Default" })
    .onConflictDoNothing({ target: profiles.id });
  await db.execute(sql`select setval(pg_get_serial_sequence('profiles','id'), greatest((select max(id) from profiles), 1))`);
  return db;
}
