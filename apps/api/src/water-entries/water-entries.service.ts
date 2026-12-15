import { Injectable, NotFoundException } from '@nestjs/common'
import type {
  CreateWaterEntryInput,
  WaterEntryInput,
  WaterLogEntry,
} from '@open-calorie-tracker/shared'
import { and, eq } from 'drizzle-orm'
import { type Writer, writeAccess, writeBatch } from '../auth/policy/write.js'
import { Database } from '../db/database.js'
import { insertOnce, removeEntry } from '../db/insert-once.js'
import { type WaterEntry, waterEntries } from '../db/schema.js'

export const toWaterLogEntry = ({ id, loggedAt, amount }: WaterEntry): WaterLogEntry => ({
  id,
  type: 'water',
  loggedAt: loggedAt.toISOString(),
  amount,
})

const ownedBy = (userId: number, id: number) =>
  and(eq(waterEntries.id, id), eq(waterEntries.userId, userId))

@Injectable()
export class WaterEntriesService {
  constructor(private readonly database: Database) {}

  async find(userId: number, id: number): Promise<Omit<WaterLogEntry, 'type'>> {
    const entry = await this.database.db
      .select()
      .from(waterEntries)
      .where(ownedBy(userId, id))
      .get()
    if (entry === undefined) throw new NotFoundException()
    return { id, loggedAt: entry.loggedAt.toISOString(), amount: entry.amount }
  }

  async create(
    actor: Writer,
    { amount, loggedAt, requestId }: CreateWaterEntryInput,
  ): Promise<WaterLogEntry> {
    const { userId, grant } = writeAccess(actor, 'log_water')
    const entry = await insertOnce(
      this.database.db,
      waterEntries,
      {
        userId,
        loggedAt: loggedAt === undefined ? new Date() : new Date(loggedAt),
        amount,
        requestId,
      },
      grant,
    )
    return toWaterLogEntry(entry)
  }

  async update(actor: Writer, id: number, { amount }: WaterEntryInput): Promise<WaterLogEntry> {
    const { userId, grant } = writeAccess(actor, 'update_water_entry')
    const { db } = this.database
    const [[entry]] = await writeBatch(db, grant, [
      db.update(waterEntries).set({ amount }).where(ownedBy(userId, id)).returning(),
    ])
    if (entry === undefined) throw new NotFoundException()
    return toWaterLogEntry(entry)
  }

  async remove(actor: Writer, id: number): Promise<void> {
    const { userId, grant } = writeAccess(actor, 'delete_water_entry')
    await removeEntry(this.database.db, 'water', userId, id, grant)
  }
}
