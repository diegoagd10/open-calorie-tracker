import { z } from 'zod'

export const WaterEntry = z.strictObject({
  id: z.number(),
  loggedAt: z.string(),
  amount: z.number(),
})

export type WaterEntry = z.infer<typeof WaterEntry>
