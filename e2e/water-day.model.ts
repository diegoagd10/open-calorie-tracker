import { z } from 'zod'

export const WaterDay = z.strictObject({
  entries: z
    .strictObject({
      id: z.number(),
      date: z.string(),
      time: z.string(),
      amount: z.number(),
      container: z.strictObject({ name: z.string(), shape: z.string() }).nullable(),
    })
    .array(),
  total: z.number(),
  containers: z.strictObject({ name: z.string(), shape: z.string(), size: z.number() }).array(),
})

export type WaterDay = z.infer<typeof WaterDay>
