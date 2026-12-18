'use server'

import {
  type DailyGoals,
  type WeightGoal,
  dailyGoalsUpdateSchema,
  weightGoalUpdateSchema,
} from '@open-calorie-tracker/shared'
import { updateDailyGoals } from '@/clients/daily-goals'
import { updateWeightGoal } from '@/clients/weight-goal'
import { type SaveResult, saveAction } from '@/lib/save-action'

export async function saveDailyGoals(changes: unknown): Promise<SaveResult<DailyGoals>> {
  return saveAction(dailyGoalsUpdateSchema.safeParse(changes), updateDailyGoals)
}

export async function saveWeightGoal(changes: unknown): Promise<SaveResult<WeightGoal>> {
  return saveAction(weightGoalUpdateSchema.safeParse(changes), updateWeightGoal)
}
