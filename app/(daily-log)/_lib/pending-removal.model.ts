import { z } from 'zod'

export const PendingRemoval = z.strictObject({
  requestId: z.string(),
  entry: z.strictObject({
    id: z.number(),
    loggedAt: z.string(),
    amount: z.number(),
    container: z.strictObject({ name: z.string(), shape: z.string() }).nullable().optional(),
  }),
  undoUntil: z.number(),
  sent: z.boolean(),
  failed: z.boolean(),
})

export type PendingRemoval = z.infer<typeof PendingRemoval>
