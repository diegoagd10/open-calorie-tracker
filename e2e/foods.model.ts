import { z } from 'zod'

export const Result = z.strictObject({
  foods: z.strictObject({ name: z.string(), calories: z.number() }).array(),
})
