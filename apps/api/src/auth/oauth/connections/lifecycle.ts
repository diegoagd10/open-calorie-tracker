import { ServiceUnavailableException } from '@nestjs/common'
import { sql } from 'drizzle-orm'
import type { Database } from '../../../db/database.js'
import { ConnectionStore, type Connection } from './store.js'

type Subject = { sub: string; clientId: string }
type BindingRow = Subject & {
  scopes: string
  tokenScopes: string | null
  spent: number
  replayUntil: number | null
}
const now = sql`cast(round(unixepoch('subsec') * 1000) as integer)`
const batchSize = 100
const abandonedAfter = 300_000
export const refreshTokenReuseInterval = 30

const retired = sql`
  SELECT s.sub FROM oauth_subjects s
  WHERE s.sub IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM oauth_pending WHERE sub=s.sub)
    AND NOT EXISTS (SELECT 1 FROM oauth_connections WHERE sub=s.sub)
  LIMIT ${batchSize}`

const binding = (row: BindingRow | undefined) =>
  row
    ? {
        ...row,
        scopes: row.scopes.split(' '),
        tokenScopes: row.tokenScopes?.split(' ') ?? [],
        replayUntil: row.replayUntil ?? null,
      }
    : null

export class GrantLifecycle {
  readonly store: ConnectionStore
  private readonly db: Database['db']
  constructor(database: Database) {
    this.db = database.db
    this.store = new ConnectionStore(database)
  }

  async forCode(digest: string) {
    const [row] = await this.db.all<BindingRow>(sql`
      SELECT s.sub,p.client_id AS clientId,p.scopes,NULL AS tokenScopes,0 AS spent,
        NULL AS replayUntil
      FROM oauth_subjects s JOIN oauth_pending p ON s.sub=p.sub
      WHERE s.authorization_code_id=${digest} AND p.expires_at>${now}
      UNION ALL
      SELECT s.sub,c.client_id AS clientId,c.scopes,NULL AS tokenScopes,1 AS spent,
        NULL AS replayUntil
      FROM oauth_subjects s JOIN oauth_connections c ON s.sub=c.sub
      WHERE s.authorization_code_id=${digest}`)
    return binding(row)
  }

  async forRefresh(digest: string) {
    const [row] = await this.db.all<BindingRow>(sql`
      SELECT c.sub,c.client_id AS clientId,c.scopes,
        (SELECT group_concat(value,' ') FROM json_each(t.scopes)) AS tokenScopes,
        t.revoked IS NOT NULL AS spent,t.rotationReplayExpiresAt AS replayUntil
      FROM issuer_oauth_refresh_token t JOIN oauth_connections c
        ON c.sub=t.userId AND c.client_id=t.clientId
      WHERE t.token=${digest} AND c.revoked_at IS NULL
        AND (c.expires_at IS NULL OR c.expires_at>${now})`)
    return binding(row)
  }

  async forRevocation(clientId: string, access: string, refresh: string) {
    const [row] = await this.db.all<Subject>(sql`
      SELECT userId AS sub,clientId FROM issuer_oauth_access_token
      WHERE clientId=${clientId} AND token=${access}
      UNION ALL
      SELECT userId AS sub,clientId FROM issuer_oauth_refresh_token
      WHERE clientId=${clientId} AND token=${refresh}`)
    return row
  }

  async close({ clientId, sub }: Subject) {
    const current = await this.store.current(clientId, sub)
    if (current) await this.store.disconnect(current.ownerId, current.grantId)
    await this.db.run(sql`DELETE FROM oauth_pending WHERE sub=${sub} AND client_id=${clientId}`)
    await this.sweep()
  }

  async limitTokens({ sub, expiresAt }: Connection, rotatedDigest?: string, ceiling?: string[]) {
    const updates =
      expiresAt === null
        ? []
        : [
            this.db.run(sql`UPDATE issuer_oauth_access_token SET expiresAt=${expiresAt}
        WHERE userId=${sub} AND expiresAt>${expiresAt}`),
            this.db.run(sql`UPDATE issuer_oauth_refresh_token SET expiresAt=${expiresAt}
        WHERE userId=${sub} AND expiresAt>${expiresAt}`),
          ]
    if (rotatedDigest) {
      const replayUntil = Date.now() + refreshTokenReuseInterval * 1000
      updates.push(
        this.db.run(sql`UPDATE issuer_oauth_refresh_token SET rotationReplayExpiresAt=${replayUntil}
          WHERE userId=${sub} AND token=${rotatedDigest} AND rotatedAt IS NOT NULL`),
      )
    }
    if (ceiling) {
      const scopes = JSON.stringify(ceiling)
      updates.push(
        this.db.run(sql`UPDATE issuer_oauth_access_token SET scopes=${scopes} WHERE userId=${sub}`),
        this.db.run(
          sql`UPDATE issuer_oauth_refresh_token SET scopes=${scopes} WHERE userId=${sub}`,
        ),
      )
    }
    await this.db.batch([
      this.db.run(sql`DELETE FROM issuer_session WHERE userId=${sub}`),
      ...updates,
    ])
  }

  async sweep() {
    try {
      await this.store.expire()
      await this.db.batch([
        this.db.run(sql`DELETE FROM issuer_verification WHERE identifier IN
          (SELECT authorization_code_id FROM oauth_subjects WHERE sub IN (${retired}))`),
        this.db.run(sql`DELETE FROM issuer_user WHERE id IN (${retired})`),
        this.db.run(sql`UPDATE oauth_subjects SET sub=NULL, authorization_code_id=NULL
          WHERE sub IN (${retired})`),
        this.db.run(sql`DELETE FROM issuer_user WHERE id IN
          (SELECT u.id FROM issuer_user u WHERE u.createdAt<=${now}-${abandonedAfter}
            AND NOT EXISTS (SELECT 1 FROM oauth_subjects WHERE sub=u.id)
            LIMIT ${batchSize})`),
        this.db.run(sql`DELETE FROM issuer_verification WHERE id IN
          (SELECT id FROM issuer_verification WHERE expiresAt<=${now} LIMIT ${batchSize})`),
        this.db.run(sql`DELETE FROM issuer_oauth_client_assertion WHERE id IN
          (SELECT id FROM issuer_oauth_client_assertion WHERE expiresAt<=${now} LIMIT ${batchSize})`),
      ])
    } catch {
      throw new ServiceUnavailableException('Cannot retire OAuth credentials')
    }
  }
}
