import { Injectable } from '@nestjs/common'
import { eq } from 'drizzle-orm'
import { Database } from '../db/database.js'
import { users } from '../db/schema.js'
import { AccessTokens } from './access-tokens.js'
import type { RestActor } from './policy/actors.js'

export type Access = { actor: RestActor; credential: string; legacyUsername?: string }

@Injectable()
export class JwtAccess {
  constructor(
    private readonly tokens: AccessTokens,
    private readonly database: Database,
  ) {}

  async resolve(credential: string): Promise<Access | null> {
    const { identity } = this.database
    const cutoff = identity.kind === 'better-auth' ? identity.cutoff : undefined
    const actor = await this.tokens.verifyAccessToken(credential, cutoff)
    if (!actor) return null
    if (actor.kind === 'api-key' || cutoff === undefined) return { actor, credential }
    const owner = await this.database.db.query.users.findFirst({
      columns: { username: true },
      where: eq(users.id, actor.userId),
    })
    return owner ? { actor, credential, legacyUsername: owner.username } : null
  }
}
