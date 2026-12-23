import { z } from 'zod'

export const Result = z.strictObject({ targetGrams: z.number().int().positive().max(1000000) })
