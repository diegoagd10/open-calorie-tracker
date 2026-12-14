import { z } from 'zod'

export const connectionSummarySchema = z.strictObject({
  grantId: z.uuidv4(),
  client: z.enum(['Claude', 'ChatGPT']),
  scopes: z.array(z.enum(['meals:read', 'meals:append', 'offline_access'])),
  approvedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
})

export const connectionSettingsSchema = z.strictObject({
  enabled: z.boolean(),
  connections: z.array(connectionSummarySchema),
})

export type ConnectionSettings = z.infer<typeof connectionSettingsSchema>
export type ConnectionSummary = z.infer<typeof connectionSummarySchema>
