import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { database } from './database'
import { weighIn } from './schema'

export const Pounds = z.number().min(50).max(999).multipleOf(0.1)

export const saveWeighIn = async (userId: string, date: string, weight: number): Promise<void> => {
  const db = await database()
  await db
    .insert(weighIn)
    .values({ userId, date, weight })
    .onConflictDoUpdate({
      target: [weighIn.userId, weighIn.date],
      set: { weight },
      setWhere: eq(weighIn.userId, userId),
    })
}
