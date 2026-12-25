import { z } from 'zod'

export const ToolAnswer = z.object({
  result: z
    .object({
      isError: z.boolean(),
      content: z.object({ text: z.string() }).array(),
    })
    .optional(),
})
