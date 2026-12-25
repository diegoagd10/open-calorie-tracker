import { z } from 'zod'

export const PendingGoal = z.strictObject({
  date: z.string(),
  measure: z.string(),
  type: z.string(),
  amount: z.number(),
})

export type PendingGoal = z.infer<typeof PendingGoal>
