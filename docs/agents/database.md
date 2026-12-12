# Database

Calocount uses Cloudflare D1. Read this file before a change to a table,
a migration or a group of related writes. Get approval before a schema change.

## Atomic writes

A Logic class that needs several writes to succeed together includes
`BackendAtomicProps` in its dependencies. Call `this.deps.atomic` with a
synchronous function that returns the statements from Storage `plan*` methods.
D1 runs the statements in order in one batch. A statement error rolls back
the batch. An update that matches zero rows can still commit.

A read before the batch can become stale. Check the expected version in each
dependent statement. For example, a meal edit checks the previous
`updatedAt` for its revision, items and meal. The final update advances the
version even if the clock did not move. Check the affected row count before
reporting success. If a statement uses SQLite `changes()`, put it immediately
after the write it checks in the same batch.

R2 writes are separate from D1. A failed response read can follow a successful
commit. Check for a database reference before deleting a new photo. If that
check fails, leave the object for scheduled cleanup.

## Database schema

Wrangler applies the SQL files in `backend/migrations/` in filename order.
Run `pnpm run db:migration:create add_notes` to create the next numbered
file. Write plain SQLite SQL in that file. Use snake_case in SQL and camelCase
in Kysely. Declare each table in the feature's `storage/types.ts` and add it
to `DatabaseSchema`. New tables have the columns of `BaseTable` in
`backend/src/features/core/database/table-kinds.ts`. Use text IDs and integer
timestamps in milliseconds. Keep the original columns of the adopted tables.

Keep changes to a new table in the file that creates it until the branch
merges. Leave gaps in old migration numbers intact. After merge, never change,
rename or delete a migration. D1 records the filename and will skip an edited
file. Write a new migration to correct an earlier change.

`pnpm run check:migrations` compares the working tree with the branch point
on main. It includes untracked migrations and applies the SQL to an empty
SQLite database. A deployment compares with the commit before the push.
The script tests also upgrade a database that contains a meal. The Worker
tests apply the same files to a fresh local D1 database.
