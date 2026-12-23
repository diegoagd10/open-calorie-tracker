import { z } from 'zod'

export const AcceptedVulnerabilities = z.strictObject({
  accepted: z
    .strictObject({
      id: z.string(),
      package: z.string(),
      until: z.string(),
      reason: z.string(),
    })
    .array(),
})
