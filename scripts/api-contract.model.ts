import { z } from 'zod'

export const ApiContract = z.object({
  tags: z.object({ name: z.string(), 'x-why-api': z.string().optional() }).array(),
  paths: z.record(
    z.string(),
    z.record(z.string(), z.object({ operationId: z.string(), tags: z.string().array() })),
  ),
})

export type Operation = { id: string; tag: string; method: string; path: string }
