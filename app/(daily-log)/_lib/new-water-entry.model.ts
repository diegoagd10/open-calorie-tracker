import { z } from 'zod'

export const NewWaterEntry = z.strictObject({
  amount: z.number(),
  requestId: z.string(),
})

export type NewWaterEntry = z.infer<typeof NewWaterEntry>
