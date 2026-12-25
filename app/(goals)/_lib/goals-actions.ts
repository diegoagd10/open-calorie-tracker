'use server'

import { z } from 'zod'
import { ownerId } from '../../_shared/_lib/owner-id'
import { saveDailyGoal } from './daily-goals'
import { GoalAmount } from './goal-amount'
import { NewGoal } from './new-goal.model'

export async function setDailyGoal(startDate: string, goal: NewGoal): Promise<void> {
  const { measure, type, amount } = NewGoal.parse(goal)
  await saveDailyGoal(await ownerId(), z.iso.date().parse(startDate), {
    measure,
    type,
    amount: GoalAmount.parse(amount),
  })
}
