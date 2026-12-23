import { z } from 'zod'

export const GoalInput = z.strictObject({ targetGrams: z.number() })
export type GoalInput = z.infer<typeof GoalInput>
