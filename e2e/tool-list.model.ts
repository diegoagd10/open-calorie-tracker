import { z } from 'zod'

export const ToolList = z.object({
  result: z.object({
    tools: z
      .object({
        name: z.string(),
        annotations: z.object({ readOnlyHint: z.boolean(), destructiveHint: z.boolean() }),
      })
      .array(),
  }),
})

export type ToolList = z.infer<typeof ToolList>
