import { z } from 'zod'

const Reference = z.object({ $ref: z.string().default('') })

export const ApiContract = z.object({
  tags: z.object({ name: z.string(), 'x-why-api': z.string().optional() }).array(),
  paths: z.record(
    z.string(),
    z.record(
      z.string(),
      z.object({
        operationId: z.string(),
        tags: z.string().array(),
        responses: z.record(z.string(), Reference),
      }),
    ),
  ),
  components: z.object({
    responses: z.record(
      z.string(),
      z.object({ content: z.record(z.string(), z.object({ schema: Reference })).default({}) }),
    ),
    schemas: z.record(
      z.string(),
      z.object({
        oneOf: Reference.array().default([]),
        properties: z
          .record(z.string(), z.object({ const: z.union([z.string(), z.number()]).optional() }))
          .default({}),
      }),
    ),
  }),
})

export type Operation = {
  id: string
  tag: string
  method: string
  path: string
  errors: [string, string][]
}
