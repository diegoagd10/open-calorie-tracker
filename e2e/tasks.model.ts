import { z } from 'zod'

export const Result = z.strictObject({ title: z.string().trim().min(1).max(160) }).array()
