import { z } from 'zod'

export const WaterEntryEdit = z.strictObject({
  amount: z.number(),
})

export type WaterEntryEdit = z.infer<typeof WaterEntryEdit>
