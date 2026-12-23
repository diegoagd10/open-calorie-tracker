import { z } from 'zod'

export const TaskResponse = z.strictObject({ tasks: z.strictObject({ title: z.string() }).array() })
export type TaskResponse = z.infer<typeof TaskResponse>
