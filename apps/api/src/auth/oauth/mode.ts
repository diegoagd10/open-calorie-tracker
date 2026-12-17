import {
  Injectable,
  type OnApplicationBootstrap,
  ServiceUnavailableException,
} from '@nestjs/common'
import { sql } from 'drizzle-orm'
import type { IssuerConfig } from '../../config/oauth.js'
import { Database } from '../../db/database.js'
import { GrantLifecycle } from './connections/lifecycle.js'
import { OAuthRuntime } from './runtime.js'
import { scopePermissions } from './scopes.js'

const BATCH_SIZE = 100

@Injectable()
export class OAuthMode implements OnApplicationBootstrap {
  constructor(
    private readonly database: Database,
    private readonly runtime: OAuthRuntime,
  ) {}

  private async removeUnsupportedRequests(mode: IssuerConfig['mode']) {
    const db = this.database.db
    let last = ''
    for (;;) {
      const intents = await db.all<{ digest: string; query: string }>(sql`
      SELECT nonce_hash AS digest,signed_query AS query FROM oauth_intents
       WHERE nonce_hash>${last} ORDER BY nonce_hash LIMIT ${BATCH_SIZE}`)
      for (const { digest, query } of intents) {
        const scopes = new URLSearchParams(query).get('scope')?.split(' ') ?? []
        if (!scopePermissions(scopes, mode)) {
          await db.run(sql`DELETE FROM oauth_intents WHERE nonce_hash=${digest}`)
        }
        last = digest
      }
      if (intents.length < BATCH_SIZE) return
    }
  }
  private async closeUnsupportedGrants(mode: IssuerConfig['mode']) {
    const grants = new GrantLifecycle(this.database)
    const granular = sql`instr(' ' || scopes, ' mcp:')>0`
    const unsupported =
      mode === 'read'
        ? sql`(${granular} OR instr(' ' || scopes || ' ', ' meals:append ')>0)`
        : granular
    let last = ''
    for (;;) {
      const batch = await this.database.db.all<{ sub: string; clientId: string }>(sql`
      SELECT sub,client_id AS clientId FROM oauth_connections
      WHERE sub>${last} AND revoked_at IS NULL AND ${unsupported}
      UNION ALL
      SELECT sub,client_id AS clientId FROM oauth_pending WHERE sub>${last} AND ${unsupported}
      ORDER BY sub LIMIT ${BATCH_SIZE}`)
      for (const subject of batch) {
        await grants.close(subject)
        last = subject.sub
      }
      if (batch.length < BATCH_SIZE) return
    }
  }
  async onApplicationBootstrap() {
    const mode = this.runtime.active?.config.mode
    if (!mode || mode === 'granular') return
    try {
      await this.removeUnsupportedRequests(mode)
      await this.closeUnsupportedGrants(mode)
    } catch {
      throw new ServiceUnavailableException('Cannot retire previous OAuth write permissions')
    }
  }
}
