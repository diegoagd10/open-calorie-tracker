import { z } from 'zod'

export const NewContainer = z.strictObject({
  name: z.string(),
  shape: z.string(),
  size: z.number(),
})

export type NewContainer = z.infer<typeof NewContainer>
