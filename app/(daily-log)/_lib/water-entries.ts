import { and, desc, eq, gte, lt } from 'drizzle-orm'
import { database } from '../../_shared/_lib/database'
import { waterContainer, waterEntry } from '../../_shared/_lib/schema'
import type { DayRange } from './day-range.model'
import type { NewWaterEntry, WaterEntry, WaterEntryEdit } from './api/models'
import { tapTime } from './tap-time'
import type { UsedContainer } from './used-container.model'

const toWaterEntry = ({
  id,
  loggedAt,
  amount,
  containerName: name,
  containerShape: shape,
}: typeof waterEntry.$inferSelect): WaterEntry => ({
  id,
  loggedAt: loggedAt.toISOString(),
  amount,
  container: name && shape ? { name, shape } : null,
})

const usedContainer = async (
  userId: string,
  containerId: string,
): Promise<UsedContainer | undefined> => {
  const db = await database()
  const [found] = await db
    .select({
      containerId: waterContainer.id,
      containerName: waterContainer.name,
      containerShape: waterContainer.shape,
    })
    .from(waterContainer)
    .where(and(eq(waterContainer.userId, userId), eq(waterContainer.id, containerId)))
  return found
}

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

export const findWaterEntry = async (
  userId: string,
  id: number,
): Promise<WaterEntry | undefined> => {
  const db = await database()
  const [found] = await db
    .select()
    .from(waterEntry)
    .where(and(eq(waterEntry.userId, userId), eq(waterEntry.id, id)))
  return found && toWaterEntry(found)
}

export const createWaterEntry = async (
  userId: string,
  { amount, containerId }: Pick<NewWaterEntry, 'amount' | 'containerId'>,
  loggedAt: Date = new Date(),
): Promise<WaterEntry> => {
  const container = containerId === undefined ? {} : await usedContainer(userId, containerId)
  const db = await database()
  const [saved] = await db
    .insert(waterEntry)
    .values({ userId, amount, loggedAt, ...container })
    .returning()
  if (!saved) throw new Error('Missing saved water entry')
  return toWaterEntry(saved)
}

export const logTap = async (
  userId: string,
  { tap, ...drink }: NewWaterEntry,
): Promise<WaterEntry | undefined> => {
  if (!tap) return createWaterEntry(userId, drink)
  const loggedAt = tapTime(tap)
  if (!loggedAt) return undefined
  if (loggedAt.getTime() === new Date(tap.at).getTime()) {
    const db = await database()
    const [saved] = await db
      .select()
      .from(waterEntry)
      .where(and(eq(waterEntry.userId, userId), eq(waterEntry.loggedAt, loggedAt)))
    if (saved) return toWaterEntry(saved)
  }
  return createWaterEntry(userId, drink, loggedAt)
}

export const updateWaterEntry = async (
  userId: string,
  id: number,
  { amount, loggedAt, containerId }: WaterEntryEdit,
): Promise<WaterEntry | undefined> => {
  const container = containerId === undefined ? {} : await usedContainer(userId, containerId)
  if (!container) return undefined
  const db = await database()
  const [updated] = await db
    .update(waterEntry)
    .set({
      ...(amount !== undefined && { amount }),
      ...(loggedAt !== undefined && { loggedAt: new Date(loggedAt) }),
      ...container,
    })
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
