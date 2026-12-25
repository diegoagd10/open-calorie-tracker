import { z } from 'zod'

export const WaterEntry = z.strictObject({
  id: z.number(),
  loggedAt: z.string(),
  amount: z.number(),
  container: z.strictObject({ name: z.string(), shape: z.string() }).nullable(),
})

export type WaterEntry = z.infer<typeof WaterEntry>
