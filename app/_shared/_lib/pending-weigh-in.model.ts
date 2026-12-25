import { z } from 'zod'

export const PendingWeighIn = z.strictObject({ date: z.string(), weight: z.number() })

export type PendingWeighIn = z.infer<typeof PendingWeighIn>
