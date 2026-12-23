import { z } from 'zod'

export const PendingRemoval = z.strictObject({
  requestId: z.string(),
  entry: z.strictObject({ id: z.number(), loggedAt: z.string(), amount: z.number() }),
  undoUntil: z.number(),
  sent: z.boolean(),
  failed: z.boolean(),
})

export type PendingRemoval = z.infer<typeof PendingRemoval>
