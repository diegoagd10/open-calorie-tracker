import { z } from 'zod'

export const TaskInput = z.strictObject({ title: z.string().trim().min(1).max(160) })
