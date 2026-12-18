'use server'

import { type DailyGoals, dailyGoalsUpdateSchema } from '@open-calorie-tracker/shared'
import { updateDailyGoals } from '@/clients/daily-goals'
import { sessionToken } from '@/lib/session'

export type SaveDailyGoalsResult =
  | { status: 'saved'; goals: DailyGoals }
  | { status: 'invalid' }
  | { status: 'unauthorized' }
  | { status: 'failed' }

export async function saveDailyGoals(changes: unknown): Promise<SaveDailyGoalsResult> {
  const update = dailyGoalsUpdateSchema.safeParse(changes)
  if (!update.success) return { status: 'invalid' }
  const token = await sessionToken()
  if (token === undefined) return { status: 'unauthorized' }
  try {
    const response = await updateDailyGoals(update.data, token)
    if (response.status === 401) return { status: 'unauthorized' }
    if (response.status === 400) return { status: 'invalid' }
    if (!response.ok) return { status: 'failed' }
    return { status: 'saved', goals: (await response.json()) as DailyGoals }
  } catch {
    return { status: 'failed' }
  }
}
