/**
 * Manual sync from the command line:
 *   npm run sync                 → full sync (catalog, enrichment, IMDb dataset)
 *   npm run sync -- catalog      → selected phases (catalog | enrich | countries | imdb)
 *   npm run sync -- --quick      → quick test: first ~2,000 titles per service, nothing removed
 */
import { migrateDb } from "./lib/db/migrate";
import { runSync, type Phase } from "./lib/sync/run";

const args = process.argv.slice(2);
const phases = args.filter((a) => !a.startsWith("--")) as Phase[];

migrateDb()
  .then(() => runSync({ trigger: "cli", phases: phases.length ? phases : undefined, quick: args.includes("--quick") }))
  .then((r) => {
    console.log(JSON.stringify(r, null, 2));
    process.exit(r.status === "failed" ? 1 : 0);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
