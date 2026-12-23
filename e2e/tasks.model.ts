import { z } from 'zod'

export const Result = z.strictObject({ tasks: z.strictObject({ title: z.string() }).array() })
