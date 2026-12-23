import { z } from 'zod'

export const SavedAnswer = z.object({ amount: z.number() })
