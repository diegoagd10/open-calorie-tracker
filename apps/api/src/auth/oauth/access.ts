import { ConflictException, Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common'
import type { ConnectionSettings, McpOperation } from '@open-calorie-tracker/shared'
import type { IssuerConfig } from '../../config/oauth.js'
import { Database } from '../../db/database.js'
import type { OAuthActor, WebActor } from '../policy/actors.js'
import { clientProfile } from './clients.js'
import { GrantLifecycle } from './connections/lifecycle.js'
import type { Connection } from './connections/store.js'
import { OAuthRuntime } from './runtime.js'
import { scopePermissions } from './scopes.js'

export type ActiveIssuer = NonNullable<OAuthRuntime['active']>
type Claims = Extract<Awaited<ReturnType<ActiveIssuer['reader']['introspect']>>, { active: true }>
type ClientGrant = Pick<Connection, 'clientId' | 'sub' | 'scopes'>

export const claimPermissions = (
  config: Pick<IssuerConfig, 'origin' | 'mode'>,
  grant: ClientGrant,
  claims: Claims,
  now: number,
) => {
  const scopes = claims.scope.split(' ')
  const valid =
    claims.token_type === 'Bearer' &&
    claims.iss === config.origin + '/api/auth' &&
    claims.aud === config.origin + '/mcp' &&
    claims.exp * 1000 > now &&
    claims.sub === grant.sub &&
    claims.client_id === grant.clientId &&
    !!clientProfile(grant.clientId) &&
    scopes.every((scope) => grant.scopes.includes(scope))
  return valid ? scopePermissions(scopes, config.mode) : null
}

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
      editable: this.editable(),
      connections: await this.grants.store.list(owner.userId),
    }
  }

  private editable() {
    return this.runtime.active?.config.mode === 'granular'
  }

  async update(owner: WebActor, grantId: string, tools: readonly McpOperation[]) {
    if (!this.editable()) throw new ConflictException('This server does not allow tool changes')
    if (!(await this.grants.store.update(owner.userId, grantId, tools)))
      throw new NotFoundException()
  }

  async disconnect(owner: WebActor, grantId: string) {
    await this.grants.store.disconnect(owner.userId, grantId)
    await this.grants.sweep()
  }
}
