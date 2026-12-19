import { z } from 'zod'
import { mcpOperationsSchema } from './api-keys.js'
import { MCP_OPERATIONS, MCP_SCOPES } from './mcp.js'

export const grantIdSchema = z.uuidv4()

const grant = {
  grantId: grantIdSchema,
  client: z.enum(['Claude', 'ChatGPT', 'Grok Bot', 'Grok Bot / Cursor']),
  approvedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable(),
}

export const connectionSummarySchema = z.strictObject({
  ...grant,
  scopes: z.array(z.enum(['meals:read', 'meals:append', 'offline_access', ...MCP_SCOPES])),
})

export const connectionSettingsSchema = z.strictObject({
  enabled: z.boolean(),
  connections: z.array(connectionSummarySchema),
})

export const connectionAccessSchema = z.strictObject({
  ...grant,
  tools: z.array(z.enum(MCP_OPERATIONS)),
  offline: z.boolean(),
})

export const connectionAccessSettingsSchema = z.strictObject({
  enabled: z.boolean(),
  editable: z.boolean(),
  connections: z.array(connectionAccessSchema),
})

export const connectionChangesSchema = z.strictObject({
  changes: z
    .partialRecord(z.enum(MCP_OPERATIONS), z.boolean())
    .refine((changes) => Object.keys(changes).length > 0, 'Change at least one tool'),
})

export const connectionToolsSchema = z.strictObject({ tools: mcpOperationsSchema })

export const waitingChangesSchema = z.array(
  z.strictObject({
    id: z.uuidv4(),
    grantId: grant.grantId,
    client: grant.client,
    changes: connectionChangesSchema.shape.changes,
    at: z.number(),
  }),
)

export type ConnectionSettings = z.infer<typeof connectionSettingsSchema>
export type ConnectionSummary = z.infer<typeof connectionSummarySchema>
export type ConnectionAccess = z.infer<typeof connectionAccessSchema>
export type ConnectionAccessSettings = z.infer<typeof connectionAccessSettingsSchema>
export type ConnectionChanges = z.infer<typeof connectionChangesSchema>['changes']
export type ConnectionTools = z.infer<typeof connectionToolsSchema>
export type WaitingChange = z.infer<typeof waitingChangesSchema>[number]
