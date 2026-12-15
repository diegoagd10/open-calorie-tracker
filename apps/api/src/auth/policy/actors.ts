import {
  API_SCOPES,
  type ApiScope,
  type McpOperation,
  type McpScope,
} from '@open-calorie-tracker/shared'
import type { JWTPayload } from 'jose'
import { z } from 'zod'

export const userIdSchema = z.int().positive().brand<'UserId'>()
export type UserId = z.output<typeof userIdSchema>

export type WebActor = { kind: 'web'; userId: UserId }
export type ApiKeyActor = {
  kind: 'api-key'
  userId: UserId
} & (
  | { scopes: readonly ApiScope[]; operations?: never; keyId?: never }
  | { scopes: readonly []; operations: readonly McpOperation[]; keyId: number }
)
export type Permission = 'meals:read' | 'meals:append' | McpScope
export type OAuthActor = {
  kind: 'oauth'
  userId: UserId
  clientId: string
  grantId: string
  permissions: readonly Permission[]
}
export type McpActor = ApiKeyActor | OAuthActor
export type RestActor = WebActor | ApiKeyActor

const subject = z
  .string()
  .regex(/^[1-9][0-9]*$/)
  .transform(Number)
  .pipe(userIdSchema)
const permissions = z
  .string()
  .transform((value) => value.split(' '))
  .pipe(z.array(z.enum(API_SCOPES)))

export const actorFromClaims = (claims: JWTPayload): ApiKeyActor | null => {
  const id = subject.safeParse(claims.sub)
  if (!id.success) return null
  if (!Object.hasOwn(claims, 'scope')) return null
  const scopes = permissions.safeParse(claims['scope'])
  if (!scopes.success) return null
  return { kind: 'api-key', userId: id.data, scopes: scopes.data }
}

export const allowsRoute = (actor: RestActor, required: ApiScope | undefined) =>
  actor.kind === 'web' ||
  (required !== undefined && !actor.operations && actor.scopes.includes(required))

export const allowsTool = (actor: ApiKeyActor, required: readonly ApiScope[]) =>
  required.length > 0 && required.every((scope) => allowsRoute(actor, scope))
