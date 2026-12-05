import { and, eq } from 'drizzle-orm'
import type { LibSQLDatabase } from 'drizzle-orm/libsql'
import type { SQLiteColumn, SQLiteInsertValue, SQLiteTable } from 'drizzle-orm/sqlite-core'
import type * as schema from './schema.js'

type OncePerRequest = SQLiteTable & { userId: SQLiteColumn; requestId: SQLiteColumn }

// oxlint-disable-next-line local/no-comments
/**
 * Inserts `values` once per user and request id, and returns the row saved for them.
 *
 * Before you call it:
 * - The table needs `requestColumns()` and `oncePerRequest()` from schema.ts. The compiler checks
 *   the columns, not the unique index: without the index, the insert fails when it runs.
 * - The client makes one request id per intent, such as one Add dialog, and sends the same id on
 *   every retry. A new id on each retry inserts a row each time.
 *
 * It returns the row of the first request that arrived. A retry gets that row unchanged, and its
 * own values are dropped. Two requests with the same id at the same time leave one row. Without a
 * request id, every call inserts a new row.
 */
export const insertOnce = async <T extends OncePerRequest>(
  db: LibSQLDatabase<typeof schema>,
  table: T,
  values: SQLiteInsertValue<T> & { userId: number; requestId?: string | undefined },
): Promise<T['$inferSelect']> => {
  const inserted = await db
    .insert(table)
    .values(values)
    .onConflictDoNothing({ target: [table.userId, table.requestId] })
    .returning()
    .get()
  if (inserted !== undefined) return inserted as T['$inferSelect']
  const saved = await db
    .select()
    .from(table as SQLiteTable)
    .where(and(eq(table.userId, values.userId), eq(table.requestId, values.requestId ?? '')))
    .get()
  if (saved === undefined) throw new Error('The request was neither inserted nor saved before')
  return saved as T['$inferSelect']
}
