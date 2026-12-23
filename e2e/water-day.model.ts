import { z } from 'zod'

export const WaterDay = z.strictObject({
  entries: z.strictObject({ id: z.number(), loggedAt: z.string(), amount: z.number() }).array(),
  total: z.number(),
})

export type WaterDay = z.infer<typeof WaterDay>
