import { z } from 'zod'

const TaskResponse = z.strictObject({ tasks: z.strictObject({ title: z.string() }).array() })
export type TaskResponse = z.infer<typeof TaskResponse>
