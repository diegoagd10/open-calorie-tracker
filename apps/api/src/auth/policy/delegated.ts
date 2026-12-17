import {
  MCP_OPERATIONS,
  type ApiScope,
  type McpOperation,
  mcpScope,
} from '@open-calorie-tracker/shared'
import { type McpActor, type OAuthActor, type Permission, allowsTool } from './actors.js'

const legacyKeys: Partial<Record<McpOperation, ApiScope[]>> = {
  get_daily_log: ['daily-log:read'],
  log_food: ['food-entries:write', 'serving-sizes:write'],
  get_food_entry: ['food-entries:read'],
  update_food_entry: ['food-entries:write', 'serving-sizes:write'],
  delete_food_entry: ['food-entries:write'],
  log_water: ['water-entries:write'],
  get_water_entry: ['water-entries:read'],
  update_water_entry: ['water-entries:write'],
  delete_water_entry: ['water-entries:write'],
  log_weight: ['weight-entries:write'],
  get_weight_history: ['weight-entries:read'],
  list_serving_sizes: ['serving-sizes:read'],
  create_serving_size: ['serving-sizes:write'],
  get_product: ['products:read'],
}

const meals: Partial<Record<McpOperation, Permission[]>> = {
  get_meals: ['meals:read'],
  get_food_entry: ['meals:read'],
  log_food: ['meals:read', 'meals:append'],
}

export const isLegacyOAuth = (actor: McpActor) =>
  actor.kind === 'oauth' && actor.permissions.includes('meals:read')

export const requiredScopes = (actor: OAuthActor, name: McpOperation): Permission[] =>
  isLegacyOAuth(actor) ? (meals[name] ?? []) : [mcpScope(name)]

export const grantedTools = (permissions: readonly string[]) => {
  const legacy = permissions.includes('meals:read')
  return MCP_OPERATIONS.filter((name) => {
    const required = legacy ? (meals[name] ?? []) : [mcpScope(name)]
    return required.length > 0 && required.every((scope) => permissions.includes(scope))
  })
}

export const operationsFor = (actor: McpActor) => {
  if (actor.kind === 'api-key' && !actor.operations) {
    return (Object.keys(legacyKeys) as McpOperation[]).filter((name) =>
      allowsTool(actor, legacyKeys[name] ?? []),
    )
  }
  if (actor.kind === 'api-key')
    return MCP_OPERATIONS.filter((name) => actor.operations?.includes(name))
  return grantedTools(actor.permissions)
}

export const resourceChallenge = (origin: string, required: readonly string[]) =>
  `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp", scope="${required.join(' ')}"`
