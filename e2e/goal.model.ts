import { z } from 'zod'

export const Result = z.strictObject({ targetGrams: z.number() })
