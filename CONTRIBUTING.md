# Contributing

Thanks for your interest in Streambuddy. It's a small personal project, so please keep changes focused.

## Reporting a problem

Open an issue with the **Bug report** template. Most helpful are:

- what you did and what you expected,
- your `COUNTRY` and which services you use,
- the relevant lines from `docker compose logs worker` or the error under *Settings → Sync*.

If the sync suddenly fails with a JustWatch or GraphQL error, JustWatch has probably changed its endpoint. Please paste the error line; there's nothing wrong on your side.

## Suggesting a feature

Open an issue with the **Feature request** template and describe the problem it solves before the solution.

## Pull requests

1. Open an issue first for anything bigger than a small fix, so we can agree on the approach.
2. Set up locally (no database server needed):
   ```bash
   npm install
   DATABASE_URL=pglite://./.data/pglite npm run seed
   DATABASE_URL=pglite://./.data/pglite npm run dev
   ```
3. Before you push:
   ```bash
   npm run typecheck
   npm test
   ```
   New sync or filter behaviour should come with a test; `test/fake-justwatch.ts` simulates the JustWatch endpoint.
4. Schema changes: edit `src/lib/db/schema.ts`, then run `npm run db:generate` and commit the new file in `drizzle/`. Migrations must keep existing user data (marks, hide rules).

Please don't lower the default request delay or add features that turn Streambuddy into a public service; see the disclaimer in the README.

By contributing you agree that your contribution is licensed under the MIT License.
