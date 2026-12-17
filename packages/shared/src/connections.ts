import { z } from 'zod'
import { MCP_SCOPES } from './mcp.js'

export const connectionSummarySchema = z.strictObject({
  grantId: z.uuidv4(),
  client: z.enum(['Claude', 'ChatGPT', 'Grok Bot', 'Grok Bot / Cursor']),
  scopes: z.array(z.enum(['meals:read', 'meals:append', 'offline_access', ...MCP_SCOPES])),
  approvedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable(),
})

export const connectionSettingsSchema = z.strictObject({
  enabled: z.boolean(),
  connections: z.array(connectionSummarySchema),
})

export type ConnectionSettings = z.infer<typeof connectionSettingsSchema>
export type ConnectionSummary = z.infer<typeof connectionSummarySchema>
