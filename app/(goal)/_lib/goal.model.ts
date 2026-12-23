import { z } from 'zod'

export const GoalInput = z.strictObject({ targetGrams: z.number().int().positive().max(1000000) })
