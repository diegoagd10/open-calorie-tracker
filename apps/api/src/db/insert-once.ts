import { and, eq } from 'drizzle-orm'
import type { LibSQLDatabase } from 'drizzle-orm/libsql'
import type { SQLiteColumn, SQLiteInsertValue, SQLiteTable } from 'drizzle-orm/sqlite-core'
import type * as schema from './schema.js'

type OncePerRequest = SQLiteTable & { userId: SQLiteColumn; requestId: SQLiteColumn }

// oxlint-disable-next-line local/no-comments
/**
 * Use it to create a row that a client may send more than once, such as an entry whose answer was
 * lost and that the user adds again. Use it when two identical rows can both be real (two glasses
 * of water), so the values cannot tell a retry from a new row and only the request id can.
 *
 * It promises that the first request to arrive creates the row, and that every request with the
 * same user and request id gets that row back unchanged, with its own values dropped. Two such
 * requests at the same time still leave one row. Without a request id, every call creates a row.
 *
 * Before you call it:
 * - The table needs `requestColumns()` and `oncePerRequest()` from schema.ts. The compiler checks
 *   the columns, not the unique index: without the index, the insert fails when it runs.
 * - The client makes one request id per intent, such as one Add dialog, and sends the same id on
 *   every retry. A new id on each retry inserts a row each time.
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
