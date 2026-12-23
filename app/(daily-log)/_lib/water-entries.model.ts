import { z } from 'zod'

export const WaterEntries = z.strictObject({
  entries: z.strictObject({ id: z.number(), loggedAt: z.string(), amount: z.number() }).array(),
})

export type WaterEntries = z.infer<typeof WaterEntries>
