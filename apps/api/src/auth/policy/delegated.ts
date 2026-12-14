import type { OAuthActor, Permission } from './actors.js'

export const allowsDelegatedTool = (actor: OAuthActor, required: readonly Permission[]) =>
  required.includes('meals:read') &&
  required.every((permission) => actor.permissions.includes(permission))

export const appendPermissions = ['meals:read', 'meals:append'] satisfies Permission[]

export const resourceChallenge = (origin: string, required: readonly Permission[]) =>
  `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp", scope="${required.join(' ')}"`
