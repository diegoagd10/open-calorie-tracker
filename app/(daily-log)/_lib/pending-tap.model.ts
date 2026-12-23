import { z } from 'zod'

export const PendingTap = z.strictObject({
  requestId: z.string(),
  amount: z.number(),
  tap: z.strictObject({ at: z.string(), date: z.string(), timeZone: z.string() }),
  failed: z.boolean(),
})

export type PendingTap = z.infer<typeof PendingTap>
