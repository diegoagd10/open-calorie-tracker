import { z } from 'zod'

const GoalResponse = z.strictObject({ targetGrams: z.number().nullable() })
export type GoalResponse = z.infer<typeof GoalResponse>
