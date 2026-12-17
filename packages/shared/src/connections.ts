import { z } from 'zod'
import { mcpOperationsSchema } from './api-keys.js'
import { MCP_OPERATIONS } from './mcp.js'

export const connectionSummarySchema = z.strictObject({
  grantId: z.uuidv4(),
  client: z.enum(['Claude', 'ChatGPT', 'Grok Bot', 'Grok Bot / Cursor']),
  tools: z.array(z.enum(MCP_OPERATIONS)),
  offline: z.boolean(),
  approvedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable(),
})

export const connectionSettingsSchema = z.strictObject({
  enabled: z.boolean(),
  editable: z.boolean(),
  connections: z.array(connectionSummarySchema),
})

export const connectionToolsSchema = z.strictObject({ tools: mcpOperationsSchema })

export type ConnectionSettings = z.infer<typeof connectionSettingsSchema>
export type ConnectionSummary = z.infer<typeof connectionSummarySchema>
export type ConnectionTools = z.infer<typeof connectionToolsSchema>
