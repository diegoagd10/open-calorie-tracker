import { GoneException, NotFoundException } from '@nestjs/common'
import { ENTRY_DELETED_MESSAGE } from '@open-calorie-tracker/shared'
import { and, eq, isNotNull, lte, type SQL, sql } from 'drizzle-orm'
import type { SQLiteColumn, SQLiteInsertValue, SQLiteTable } from 'drizzle-orm/sqlite-core'
import { writeBatch } from '../auth/policy/write.js'
import type { Database } from './database.js'
import { deletedRequests, foodEntries, waterEntries } from './schema.js'

type OncePerRequest = SQLiteTable & { userId: SQLiteColumn; requestId: SQLiteColumn }

const sameRequest = (table: OncePerRequest, userId: number, requestId: string) =>
  and(eq(table.userId, userId), eq(table.requestId, requestId))

export const foodRequest = (userId: number, requestId: string) => {
  const saved = sameRequest(foodEntries, userId, requestId)
  const notDeleted = sql`NOT EXISTS (SELECT 1 FROM deleted_requests
    WHERE user_id=${userId} AND type='food' AND request_id=${requestId}
      AND expires_at > unixepoch('subsec') * 1000)`
  const missing = sql`NOT EXISTS (SELECT 1 FROM ${foodEntries} WHERE ${saved})`
  return { saved, notDeleted, missing }
}

// oxlint-disable-next-line local/no-comments
/**
 * Use it to create a row that a client may send more than once, such as an entry whose answer was
 * lost and that the user adds again. Use it when two identical rows can both be real (two glasses
 * of water), so the values cannot tell a retry from a new row and only the request id can.
 *
 * It promises that the first request to arrive creates the row, and that every request with the
 * same user, entry type and request id gets the saved row back. After removeEntry deletes the
 * row, a BEFORE INSERT trigger ignores retries for 30 days. If neither the insert nor the lookup
 * finds a row, the entry is gone. Without a request id, every call creates a row.
 *
 * Before you call it:
 * - The table needs `requestColumns()` and `oncePerRequest()` from schema.ts. The compiler checks
 *   the columns, not the unique index: without the index, the insert fails when it runs.
 * - The client makes one request id per intent, such as one Add dialog, and sends the same id on
 *   every retry. A new id on each retry inserts a row each time.
 */
export const insertOnce = async <T extends OncePerRequest>(
  db: Database['db'],
  table: T,
  values: SQLiteInsertValue<T> & { userId: number; requestId?: string | undefined },
  grant?: SQL,
): Promise<T['$inferSelect']> => {
  const insert = db
    .insert(table)
    .values(values)
    .onConflictDoNothing({ target: [table.userId, table.requestId] })
    .returning()
  const lookup = db
    .select()
    .from(table as SQLiteTable)
    .where(sameRequest(table, values.userId, values.requestId ?? ''))
  if (grant !== undefined) {
    const [[inserted], [saved]] = await writeBatch(db, grant, [insert, lookup])
    if (inserted === undefined && saved === undefined)
      throw new GoneException(ENTRY_DELETED_MESSAGE)
    return (inserted ?? saved) as T['$inferSelect']
  }
  const inserted = await insert.get()
  if (inserted !== undefined) return inserted as T['$inferSelect']
  const saved = await lookup.get()
  if (saved === undefined) throw new GoneException(ENTRY_DELETED_MESSAGE)
  return saved as T['$inferSelect']
}

const REQUEST_RETENTION_MS = 30 * 24 * 60 * 60 * 1000
const nowMs = sql`cast(round(unixepoch('subsec') * 1000) as integer)`

export const removeEntry = async (
  db: Database['db'],
  type: 'food' | 'water',
  userId: number,
  id: number,
  grant?: SQL,
) => {
  const table = type === 'food' ? foodEntries : waterEntries
  const owned = and(eq(table.userId, userId), eq(table.id, id))
  const [, , removed] = await writeBatch(db, grant, [
    db.delete(deletedRequests).where(lte(deletedRequests.expiresAt, nowMs)),
    db.insert(deletedRequests).select(
      db
        .select({
          userId: table.userId,
          type: sql`${type}`.as('type'),
          requestId: table.requestId,
          expiresAt: sql`${nowMs} + ${REQUEST_RETENTION_MS}`.as('expires_at'),
        })
        .from(table)
        .where(and(owned, isNotNull(table.requestId))),
    ),
    db.delete(table).where(owned).returning({ id: table.id }),
  ])
  if (removed.length === 0) throw new NotFoundException()
}
