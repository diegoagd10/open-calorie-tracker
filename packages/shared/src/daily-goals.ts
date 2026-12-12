import { z } from 'zod'
import type { DailyGoals } from './daily-log'
import { nutrientRecord } from './nutrients'

export const MAX_DAILY_GOAL = 99_999

export const DAILY_GOAL_ERROR = `Enter a number from 1 to ${MAX_DAILY_GOAL}`

const goalValue = z
  .number({ error: DAILY_GOAL_ERROR })
  .int(DAILY_GOAL_ERROR)
  .min(1, DAILY_GOAL_ERROR)
  .max(MAX_DAILY_GOAL, DAILY_GOAL_ERROR)

const goal = goalValue.exactOptional()

export const dailyGoalsUpdateSchema = z.strictObject({
  calories: goal,
  ...nutrientRecord(() => goal),
  water: goal,
} satisfies Record<keyof DailyGoals, typeof goal>)

export type DailyGoalsUpdate = z.infer<typeof dailyGoalsUpdateSchema>

export const dailyGoalInputSchema = z.string().regex(/^\d+$/).transform(Number).pipe(goalValue)

export const DAILY_GOAL_INPUT_ERROR = `Enter a whole number from 1 to ${MAX_DAILY_GOAL}`
