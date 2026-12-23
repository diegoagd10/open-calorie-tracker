export const databaseFile = 'app/_shared/_lib/database.ts'

export const rules = {
  'driver-import': `Only ${databaseFile} may import a SQLite or SQL driver (node:sqlite, better-sqlite3, @libsql/client, sqlite3, bun:sqlite, pg, mysql2). Everything else reads and writes through the Drizzle database() it exports.`,
  'driver-client':
    'Do not reach the raw driver through Drizzle: $client hands you a connection that runs any string. Write the query with the Drizzle query builder instead.',
  'driver-call':
    'Do not call prepare() or exec() (except exec() on a regular expression), nor run(), all(), query(), execute(), executeMultiple() or iterate() with an argument (except Promise.all()), nor values() with a string. Do not use run, all, get or values of the Drizzle database in any form. Those run text as a statement, wherever the text comes from. Use the Drizzle query builder: select(), insert(), update(), delete(), transaction().',
  'sql-tag':
    'Do not import or use the sql tag (or sql.raw, sql.identifier) from drizzle-orm or kysely. It is a way to write statements by hand. Use the builder helpers from drizzle-orm (eq, and, gt, inArray, count, ...). Schema changes go in app/_shared/_lib/schema.ts and pnpm exec drizzle-kit generate writes the migration into drizzle/.',
  'sql-string':
    'A string or template literal reads like a statement (an uppercase select-from, insert-into, update-set, delete-from, create/alter/drop table, pragma, begin/commit/rollback). Write it with the Drizzle query builder, or for the schema edit app/_shared/_lib/schema.ts and generate a migration.',
} as const
