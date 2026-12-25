import { z } from 'zod'

export const LoggedWater = z.strictObject({
  id: z.number(),
  date: z.string(),
  time: z.string(),
  amount: z.number(),
  container: z.strictObject({ name: z.string(), shape: z.string() }).nullable(),
})
