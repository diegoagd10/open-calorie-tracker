import { z } from 'zod'

export const TaskInput = z.strictObject({ title: z.string() })
export type TaskInput = z.infer<typeof TaskInput>
