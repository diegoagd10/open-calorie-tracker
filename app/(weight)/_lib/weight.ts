import { asc, eq } from 'drizzle-orm'
import { database } from '../../_shared/_lib/database'
import { weighIn, weightGoal } from '../../_shared/_lib/schema'
import type { Weight } from './weight.model'

export const findWeight = async (userId: string): Promise<Weight> => {
  const db = await database()
  const [weighIns, [goal]] = await db.batch([
    db
      .select({ date: weighIn.date, weight: weighIn.weight })
      .from(weighIn)
      .where(eq(weighIn.userId, userId))
      .orderBy(asc(weighIn.date)),
    db.select().from(weightGoal).where(eq(weightGoal.userId, userId)),
  ])
  return { weighIns, goalWeight: goal?.goalWeight }
}

export const saveGoalWeight = async (userId: string, goalWeight: number): Promise<void> => {
  const db = await database()
  await db
    .insert(weightGoal)
    .values({ userId, goalWeight })
    .onConflictDoUpdate({
      target: weightGoal.userId,
      set: { goalWeight },
      setWhere: eq(weightGoal.userId, userId),
    })
}
