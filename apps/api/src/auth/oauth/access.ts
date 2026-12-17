import { ConflictException, Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common'
import {
  type ConnectionAccessSettings,
  type ConnectionChanges,
  type ConnectionSettings,
  mcpScope,
} from '@open-calorie-tracker/shared'
import type { IssuerConfig } from '../../config/oauth.js'
import { Database } from '../../db/database.js'
import type { OAuthActor, Permission, WebActor } from '../policy/actors.js'
import { grantedTools } from '../policy/delegated.js'
import { clientProfile } from './clients.js'
import { GrantLifecycle } from './connections/lifecycle.js'
import { issuerScopes } from './metadata.js'
import type { Connection } from './connections/store.js'
import { OAuthRuntime } from './runtime.js'
import { scopePermissions } from './scopes.js'

export type ActiveIssuer = NonNullable<OAuthRuntime['active']>
type Claims = Extract<Awaited<ReturnType<ActiveIssuer['reader']['introspect']>>, { active: true }>
type ClientGrant = Pick<Connection, 'clientId' | 'sub' | 'scopes'>
const vocabulary = new Set(issuerScopes({ origin: '', mode: 'granular' }))

export const validClaims = (
  config: Pick<IssuerConfig, 'origin'>,
  grant: Pick<Connection, 'clientId' | 'sub'>,
  claims: Claims,
  now: number,
) =>
  claims.token_type === 'Bearer' &&
  claims.iss === config.origin + '/api/auth' &&
  claims.aud === config.origin + '/mcp' &&
  claims.exp * 1000 > now &&
  claims.sub === grant.sub &&
  claims.client_id === grant.clientId &&
  !!clientProfile(grant.clientId)

export const effectivePermissions = (
  mode: IssuerConfig['mode'],
  token: readonly string[],
  grant: readonly string[],
): Permission[] | null => {
  if (new Set(token).size !== token.length || !token.every((scope) => vocabulary.has(scope)))
    return null
  const raw = scopePermissions(
    token.filter((scope) => grant.includes(scope)),
    mode,
  )
  if (mode !== 'granular') return raw
  const allowed = grantedTools(grant)
  const tools = grantedTools(token).filter((tool) => allowed.includes(tool))
  if (tools.length === 0) return null
  return raw && grantedTools(raw).join() === tools.join() ? raw : tools.map(mcpScope)
}

export const claimPermissions = (
  config: Pick<IssuerConfig, 'origin' | 'mode'>,
  grant: ClientGrant,
  claims: Claims,
  now: number,
) =>
  validClaims(config, grant, claims, now)
    ? effectivePermissions(config.mode, claims.scope.split(' '), grant.scopes)
    : null

export const delegatedActor = (
  config: Pick<IssuerConfig, 'origin' | 'mode'>,
  grant: Connection,
  claims: Claims,
  now: number,
): OAuthActor | null => {
  const permissions = claimPermissions(config, grant, claims, now)
  if ((grant.expiresAt !== null && grant.expiresAt <= now) || !permissions) return null
  return {
    kind: 'oauth',
    userId: grant.ownerId,
    clientId: grant.clientId,
    grantId: grant.grantId,
    permissions,
  }
}

@Injectable()
export class OAuthAccess implements OnModuleInit {
  private readonly grants: GrantLifecycle
  constructor(
    database: Database,
    private readonly runtime: OAuthRuntime,
  ) {
    this.grants = new GrantLifecycle(database)
  }

  async onModuleInit() {
    await this.grants.sweep()
  }

  async resolve(token: string): Promise<OAuthActor | null> {
    const active = this.runtime.active
    if (!active || !token || /[.\s]/.test(token)) return null
    const claims = await active.reader.introspect(token)
    if (!claims.active) return null
    const grant = await this.grants.store.current(claims.client_id, claims.sub)
    return grant && delegatedActor(active.config, grant, claims, Date.now())
  }

  async list(owner: WebActor): Promise<ConnectionSettings> {
    return {
      enabled: Boolean(this.runtime.active),
      connections: await this.grants.store.list(owner.userId),
    }
  }

  async access(owner: WebActor): Promise<ConnectionAccessSettings> {
    const { enabled, connections } = await this.list(owner)
    return {
      enabled,
      editable: this.editable(),
      connections: connections.map(({ scopes, ...grant }) => ({
        ...grant,
        tools: grantedTools(scopes),
        offline: scopes.includes('offline_access'),
      })),
    }
  }

  private editable() {
    return this.runtime.active?.config.mode === 'granular'
  }

  async change(owner: WebActor, grantId: string, changes: ConnectionChanges) {
    if (!this.editable()) throw new ConflictException('This server does not allow tool changes')
    const tools = await this.grants.store.change(owner.userId, grantId, changes)
    if (!tools) throw new NotFoundException()
    if (tools.length === 0)
      throw new ConflictException(
        'An app needs at least one tool. To remove all access, disconnect.',
      )
    return { tools }
  }

  async disconnect(owner: WebActor, grantId: string) {
    await this.grants.store.disconnect(owner.userId, grantId)
    await this.grants.sweep()
  }
}
