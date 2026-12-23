import { and, desc, eq, gte, lt } from 'drizzle-orm'
import { database } from '../../_shared/_lib/database'
import { waterEntry } from '../../_shared/_lib/schema'
import type { DayRange } from './day.model'
import type { NewWaterEntry } from './new-water-entry.model'
import type { WaterEntry } from './water-entry.model'

const toWaterEntry = ({ id, loggedAt, amount }: typeof waterEntry.$inferSelect): WaterEntry => ({
  id,
  loggedAt: loggedAt.toISOString(),
  amount,
})

export const findWaterEntries = async (
  userId: string,
  { start, end }: DayRange,
): Promise<WaterEntry[]> => {
  const db = await database()
  const rows = await db
    .select()
    .from(waterEntry)
    .where(
      and(
        eq(waterEntry.userId, userId),
        gte(waterEntry.loggedAt, start),
        lt(waterEntry.loggedAt, end),
      ),
    )
    .orderBy(desc(waterEntry.loggedAt), desc(waterEntry.id))
  return rows.map(toWaterEntry)
}

export const createWaterEntry = async (
  userId: string,
  { amount, requestId }: NewWaterEntry,
): Promise<WaterEntry> => {
  const db = await database()
  await db
    .insert(waterEntry)
    .values({ userId, amount, requestId, loggedAt: new Date() })
    .onConflictDoNothing({ target: [waterEntry.userId, waterEntry.requestId] })
  const [saved] = await db
    .select()
    .from(waterEntry)
    .where(and(eq(waterEntry.userId, userId), eq(waterEntry.requestId, requestId)))
  if (!saved) throw new Error('Missing saved water entry')
  return toWaterEntry(saved)
}

export const updateWaterEntry = async (
  userId: string,
  id: number,
  amount: number,
): Promise<WaterEntry | undefined> => {
  const db = await database()
  const [updated] = await db
    .update(waterEntry)
    .set({ amount })
    .where(and(eq(waterEntry.userId, userId), eq(waterEntry.id, id)))
    .returning()
  return updated && toWaterEntry(updated)
}

export const removeWaterEntry = async (userId: string, id: number): Promise<boolean> => {
  const db = await database()
  const removed = await db
    .delete(waterEntry)
    .where(and(eq(waterEntry.userId, userId), eq(waterEntry.id, id)))
    .returning({ id: waterEntry.id })
  return removed.length > 0
}
