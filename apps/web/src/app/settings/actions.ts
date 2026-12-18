'use server'

import {
  type DailyGoals,
  type WeightGoal,
  dailyGoalsUpdateSchema,
  weightGoalUpdateSchema,
} from '@open-calorie-tracker/shared'
import { updateDailyGoals } from '@/clients/daily-goals'
import { updateWeightGoal } from '@/clients/weight-goal'
import { sessionToken } from '@/lib/session'

export type SaveResult<T> =
  | { status: 'saved'; value: T }
  | { status: 'invalid' }
  | { status: 'unauthorized' }
  | { status: 'failed' }

const save = async <I, T>(
  input: { success: true; data: I } | { success: false },
  send: (update: I, token: string) => Promise<Response>,
): Promise<SaveResult<T>> => {
  if (!input.success) return { status: 'invalid' }
  const token = await sessionToken()
  if (token === undefined) return { status: 'unauthorized' }
  try {
    const response = await send(input.data, token)
    if (response.status === 401) return { status: 'unauthorized' }
    if (response.status === 400) return { status: 'invalid' }
    if (!response.ok) return { status: 'failed' }
    return { status: 'saved', value: (await response.json()) as T }
  } catch {
    return { status: 'failed' }
  }
}

export async function saveDailyGoals(changes: unknown): Promise<SaveResult<DailyGoals>> {
  return save(dailyGoalsUpdateSchema.safeParse(changes), updateDailyGoals)
}

export async function saveWeightGoal(changes: unknown): Promise<SaveResult<WeightGoal>> {
  return save(weightGoalUpdateSchema.safeParse(changes), updateWeightGoal)
}
