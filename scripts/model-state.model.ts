import { z } from 'zod'

export const ModelState = z.strictObject({
  arrived: z.number(),
  sender: z.number().array(),
  request: z.string().array(),
  answer: z.number().array(),
  memory: z.number().array(),
  created: z.number().array(),
  deleted: z.boolean().array(),
  restarts: z.number(),
})

export type ModelState = z.infer<typeof ModelState>
