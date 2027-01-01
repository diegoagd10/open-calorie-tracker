import { and, eq } from 'drizzle-orm'
import { database } from './database'
import { meal } from './schema'

export const saveMealSeen = async (userId: string, id: string): Promise<void> => {
  const db = await database()
  await db
    .update(meal)
    .set({ isNew: false })
    .where(and(eq(meal.userId, userId), eq(meal.id, id)))
}
