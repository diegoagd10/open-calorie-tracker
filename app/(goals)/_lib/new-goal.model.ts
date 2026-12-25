import { z } from 'zod'

export const NewGoal = z.strictObject({
  measure: z.string(),
  type: z.string(),
  amount: z.number(),
})

export type NewGoal = z.infer<typeof NewGoal>
