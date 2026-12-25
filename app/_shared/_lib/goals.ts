import { and, asc, eq, lte } from 'drizzle-orm'
import type { DailyGoal, GoalFrom } from './daily-goal.model'
import { database } from './database'
import { dailyGoal } from './schema'

export const calorieGoalsUntil = async (userId: string, date: string): Promise<GoalFrom[]> => {
  const db = await database()
  return db
    .select({
      startDate: dailyGoal.startDate,
      measure: dailyGoal.measure,
      type: dailyGoal.type,
      amount: dailyGoal.amount,
    })
    .from(dailyGoal)
    .where(
      and(
        eq(dailyGoal.userId, userId),
        eq(dailyGoal.measure, 'calories'),
        lte(dailyGoal.startDate, date),
      ),
    )
    .orderBy(asc(dailyGoal.startDate))
}

export const goalsOn = async (userId: string, date: string): Promise<DailyGoal[]> => {
  const db = await database()
  const rows = await db
    .select({ measure: dailyGoal.measure, type: dailyGoal.type, amount: dailyGoal.amount })
    .from(dailyGoal)
    .where(and(eq(dailyGoal.userId, userId), lte(dailyGoal.startDate, date)))
    .orderBy(asc(dailyGoal.startDate))
  return [...new Map(rows.map((goal) => [goal.measure, goal])).values()]
}
