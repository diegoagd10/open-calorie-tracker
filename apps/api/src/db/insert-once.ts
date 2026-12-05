import { and, eq } from 'drizzle-orm'
import type { LibSQLDatabase } from 'drizzle-orm/libsql'
import type { SQLiteColumn, SQLiteInsertValue, SQLiteTable } from 'drizzle-orm/sqlite-core'
import type * as schema from './schema.js'

type OncePerRequest = SQLiteTable & { userId: SQLiteColumn; requestId: SQLiteColumn }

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
