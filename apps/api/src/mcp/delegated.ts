import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import {
  MCP_PERMISSIONS,
  type McpOperation,
  INSUFFICIENT_SCOPE_MESSAGE,
} from '@open-calorie-tracker/shared'
import type { OAuthActor } from '../auth/policy/actors.js'
import { requiredScopes, resourceChallenge } from '../auth/policy/delegated.js'
import type { IssuerConfig } from '../config/oauth.js'

export const oauthDescriptor = (actor: OAuthActor, name: McpOperation) => {
  const securitySchemes = [{ type: 'oauth2', scopes: requiredScopes(actor, name) }]
  return {
    securitySchemes,
    _meta: { securitySchemes },
    annotations: {
      readOnlyHint: !MCP_PERMISSIONS[name].write,
      destructiveHint:
        name.startsWith('delete_') || name.startsWith('update_') || name === 'log_weight',
      idempotentHint:
        !MCP_PERMISSIONS[name].write || name === 'log_food' || name === 'create_serving_size',
      openWorldHint: name === 'get_product',
    },
  }
}

export const deniedTool = (
  actor: OAuthActor,
  config: Pick<IssuerConfig, 'origin' | 'mode'>,
  name: McpOperation | undefined,
): CallToolResult => {
  const scopes = name && config.mode !== 'read' ? requiredScopes(actor, name) : []
  if (!scopes.length)
    return { isError: true, content: [{ type: 'text', text: 'Tool unavailable' }] }
  return {
    isError: true,
    content: [{ type: 'text', text: INSUFFICIENT_SCOPE_MESSAGE }],
    _meta: {
      'mcp/www_authenticate': [
        resourceChallenge(config.origin, scopes) + ', error="insufficient_scope"',
      ],
    },
  }
}
