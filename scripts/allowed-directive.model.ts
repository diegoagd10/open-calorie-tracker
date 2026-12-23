import { z } from 'zod'

export const AllowedDirective = z.strictObject({
  file: z.string(),
  directive: z.string(),
  reason: z.string(),
})

export type AllowedDirective = z.infer<typeof AllowedDirective>
