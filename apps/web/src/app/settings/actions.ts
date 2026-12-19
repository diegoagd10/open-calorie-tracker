'use server'

import {
  type ApiKey,
  type DailyGoals,
  type WeightGoal,
  apiKeyCreateSchema,
  changePasswordSchema,
  grantIdSchema,
  dailyGoalsUpdateSchema,
  weightGoalUpdateSchema,
} from '@open-calorie-tracker/shared'
import { createApiKey, deleteApiKey } from '@/clients/api-keys'
import { disconnect } from '@/clients/connections'
import { updateDailyGoals } from '@/clients/daily-goals'
import { changePassword } from '@/clients/password'
import { updateWeightGoal } from '@/clients/weight-goal'
import { type SaveResult, positiveId, saveAction } from '@/lib/save-action'

export async function saveDailyGoals(changes: unknown): Promise<SaveResult<DailyGoals>> {
  return saveAction(dailyGoalsUpdateSchema.safeParse(changes), updateDailyGoals)
}

export async function saveWeightGoal(changes: unknown): Promise<SaveResult<WeightGoal>> {
  return saveAction(weightGoalUpdateSchema.safeParse(changes), updateWeightGoal)
}

export async function addApiKey(input: unknown): Promise<SaveResult<ApiKey, 'taken'>> {
  return saveAction(apiKeyCreateSchema.safeParse(input), createApiKey, { 409: 'taken' })
}

export async function revokeApiKey(id: unknown): Promise<SaveResult<undefined, 'gone'>> {
  return saveAction(positiveId(id), deleteApiKey, { 404: 'gone' })
}

export async function updatePassword(input: unknown): Promise<SaveResult<undefined, 'incorrect'>> {
  return saveAction(changePasswordSchema.safeParse(input), changePassword, { 403: 'incorrect' })
}

export async function disconnectApp(id: unknown): Promise<SaveResult<undefined, 'gone'>> {
  return saveAction(grantIdSchema.safeParse(id), (grant, token) => disconnect(token, grant), {
    404: 'gone',
  })
}
