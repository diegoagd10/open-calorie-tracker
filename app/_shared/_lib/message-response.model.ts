import { z } from 'zod'

export const MessageResponse = z.strictObject({
  message: z.string(),
})

export type MessageResponse = z.infer<typeof MessageResponse>
