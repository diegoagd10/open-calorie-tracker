import { z } from 'zod'

export const createRequestSchema = z.object({
  requestId: z.uuid().optional(),
})
