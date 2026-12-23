import { z } from 'zod'

export const AuditReport = z.object({
  advisories: z
    .object({
      title: z.string(),
      module_name: z.string(),
      severity: z.string(),
      patched_versions: z.string().nullable(),
      cwe: z.string().nullable().optional(),
      github_advisory_id: z.string(),
      url: z.string(),
      findings: z.object({ dev: z.boolean(), paths: z.string().array() }).array(),
    })
    .array(),
  metadata: z.object({ totalDependencies: z.number() }),
})

export type AuditReport = z.infer<typeof AuditReport>
