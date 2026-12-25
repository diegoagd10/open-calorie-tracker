import { asc, eq } from 'drizzle-orm'
import { database } from './database'
import { waterContainer } from './schema'
import type { WaterContainer } from './water-container.model'

export const findContainers = async (userId: string): Promise<WaterContainer[]> => {
  const db = await database()
  return db
    .select({
      id: waterContainer.id,
      name: waterContainer.name,
      shape: waterContainer.shape,
      size: waterContainer.size,
    })
    .from(waterContainer)
    .where(eq(waterContainer.userId, userId))
    .orderBy(asc(waterContainer.position))
}
