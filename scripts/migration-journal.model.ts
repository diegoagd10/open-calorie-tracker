import { z } from 'zod'

export const MigrationJournal = z.object({
  entries: z
    .object({
      tag: z.string(),
      when: z.number(),
    })
    .array(),
})
