import { servingSizeKey } from '@open-calorie-tracker/shared'
import { and, asc, eq, gt, isNull } from 'drizzle-orm'
import type { Database } from './database.js'
import { servingSizeKeys, servingSizes } from './schema.js'

const BATCH_SIZE = 250

export const backfillServingSizeKeys = async (db: Database['db']) => {
  let after = 0
  for (;;) {
    const missing = await db
      .select({ userId: servingSizes.userId, id: servingSizes.id, name: servingSizes.name })
      .from(servingSizes)
      .leftJoin(servingSizeKeys, eq(servingSizeKeys.servingSizeId, servingSizes.id))
      .where(and(gt(servingSizes.id, after), isNull(servingSizeKeys.servingSizeId)))
      .orderBy(asc(servingSizes.id))
      .limit(BATCH_SIZE)
    const last = missing.at(-1)
    if (last === undefined) return
    await db
      .insert(servingSizeKeys)
      .values(
        missing.map(({ userId, id, name }) => ({
          userId,
          key: servingSizeKey(name),
          servingSizeId: id,
        })),
      )
      .onConflictDoNothing()
    after = last.id
  }
}
