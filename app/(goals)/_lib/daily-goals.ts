import { eq } from 'drizzle-orm'
import type { DailyGoal } from '../../_shared/_lib/daily-goal.model'
import { database } from '../../_shared/_lib/database'
import { dailyGoal } from '../../_shared/_lib/schema'

export const saveDailyGoal = async (
  userId: string,
  startDate: string,
  { measure, type, amount }: DailyGoal,
): Promise<DailyGoal> => {
  const db = await database()
  await db
    .insert(dailyGoal)
    .values({ userId, startDate, measure, type, amount })
    .onConflictDoUpdate({
      target: [dailyGoal.userId, dailyGoal.measure, dailyGoal.startDate],
      set: { type, amount },
      setWhere: eq(dailyGoal.userId, userId),
    })
  return { measure, type, amount }
}
