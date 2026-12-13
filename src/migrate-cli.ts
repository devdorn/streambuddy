import { migrateDb } from "./lib/db/migrate";

migrateDb()
  .then(() => {
    console.log("[migrate] database is up to date");
    process.exit(0);
  })
  .catch((err) => {
    console.error("[migrate] failed", err);
    process.exit(1);
  });
