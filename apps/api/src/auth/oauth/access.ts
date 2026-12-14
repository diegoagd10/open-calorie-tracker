import { Injectable, type OnModuleInit } from '@nestjs/common'
import type { ConnectionSettings } from '@open-calorie-tracker/shared'
import type { IssuerConfig } from '../../config/oauth.js'
import { Database } from '../../db/database.js'
import type { OAuthActor, WebActor } from '../policy/actors.js'
import { clientProfile } from './clients.js'
import { GrantLifecycle } from './connections/lifecycle.js'
import type { Connection } from './connections/store.js'
import { issuerScopes } from './metadata.js'
import { OAuthRuntime } from './runtime.js'

export type ActiveIssuer = NonNullable<OAuthRuntime['active']>
type Claims = Extract<Awaited<ReturnType<ActiveIssuer['reader']['introspect']>>, { active: true }>
type ClientGrant = Pick<Connection, 'clientId' | 'sub' | 'scopes'>

export const allowsClaims = (
  config: Pick<IssuerConfig, 'origin' | 'mode'>,
  grant: ClientGrant,
  claims: Claims,
  now: number,
) => {
  const scopes = claims.scope.split(' ')
  const allowed = issuerScopes(config)
  return (
    claims.token_type === 'Bearer' &&
    claims.iss === config.origin + '/api/auth' &&
    claims.aud === config.origin + '/mcp' &&
    claims.exp * 1000 > now &&
    claims.sub === grant.sub &&
    claims.client_id === grant.clientId &&
    !!clientProfile(grant.clientId) &&
    scopes.includes('meals:read') &&
    scopes.length === new Set(scopes).size &&
    scopes.every((scope) => allowed.includes(scope) && grant.scopes.includes(scope))
  )
}

export const delegatedActor = (
  config: Pick<IssuerConfig, 'origin' | 'mode'>,
  grant: Connection,
  claims: Claims,
  now: number,
): OAuthActor | null => {
  if (grant.expiresAt <= now || !allowsClaims(config, grant, claims, now)) return null
  return {
    kind: 'oauth',
    userId: grant.ownerId,
    clientId: grant.clientId,
    grantId: grant.grantId,
    permissions: claims.scope.split(' ').includes('meals:append')
      ? ['meals:read', 'meals:append']
      : ['meals:read'],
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

  async disconnect(owner: WebActor, grantId: string) {
    await this.grants.store.disconnect(owner.userId, grantId)
    await this.grants.sweep()
  }
}
