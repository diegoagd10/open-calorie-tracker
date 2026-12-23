import { z } from 'zod'

export const GoalResponse = z.strictObject({ targetGrams: z.number().nullable() })
export type GoalResponse = z.infer<typeof GoalResponse>
