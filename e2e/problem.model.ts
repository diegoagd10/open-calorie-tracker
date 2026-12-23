import { z } from 'zod'

export const Problem = z.strictObject({
  status: z.number(),
  code: z.string(),
  detail: z.string(),
  errors: z.strictObject({ field: z.string(), detail: z.string() }).array().optional(),
})

export type Problem = z.infer<typeof Problem>
