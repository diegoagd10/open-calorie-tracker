import { z } from 'zod'

export const GitHubEvent = z.object({
  before: z.string().optional(),
  pull_request: z
    .object({
      title: z.string(),
      body: z.string().nullable().optional(),
      base: z.object({ sha: z.string() }),
      head: z.object({ sha: z.string() }),
    })
    .optional(),
})

export type GitHubEvent = z.infer<typeof GitHubEvent>
