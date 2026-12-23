import { z } from 'zod'

export const Result = z
  .strictObject({
    name: z.string().trim().min(1).max(100),
    calories: z.number().int().min(0).max(100000),
  })
  .array()
