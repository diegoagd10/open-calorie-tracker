import { z } from 'zod'

export const WaterDay = z.strictObject({
  entries: z
    .strictObject({
      id: z.number(),
      loggedAt: z.string(),
      amount: z.number(),
      container: z.strictObject({ name: z.string(), shape: z.string() }).nullable(),
    })
    .array(),
  total: z.number(),
})

export type WaterDay = z.infer<typeof WaterDay>
