import { ServiceUnavailableException } from '@nestjs/common'
import {
  API_KEY_EXPIRES_IN,
  type ApiKeyExpiresIn,
  connectionSummarySchema,
  type McpOperation,
  mcpScope,
} from '@open-calorie-tracker/shared'
import { type SQL, sql } from 'drizzle-orm'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type { Database } from '../../../db/database.js'
import { type UserId, userIdSchema } from '../../policy/actors.js'
import { grantedTools } from '../../policy/delegated.js'
import { clientProfile } from '../clients.js'
import { scopePermissions } from '../scopes.js'

const FIVE_MINUTES = 5 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const EXPIRY_BATCH = 100
const newNonce = () => randomBytes(32).toString('base64url')
const digest = (value: string) => createHash('sha256').update(value).digest('base64url')

type Intent = { clientId: string; query: string; expiresAt: number }
type Approval = {
  nonce: string
  ownerId: UserId
  sub: string
  scopes: readonly string[]
  authorizationCodeId?: string
  lifetime?: ApiKeyExpiresIn
}
export type Connection = {
  ownerId: UserId
  clientId: string
  grantId: string
  sub: string
  scopes: readonly string[]
  revision: number
  expiresAt: number | null
}

type GrantRow = Omit<Connection, 'ownerId' | 'scopes'> & { ownerId: number; scopes: string }
const intentFields = sql`client_id AS clientId, signed_query AS query, expires_at AS expiresAt`
const grantFields = sql`owner_id AS ownerId, client_id AS clientId, grant_id AS grantId,
  sub, scopes, revision, expires_at AS expiresAt`

const toConnection = (row: GrantRow | null | undefined): Connection | null => {
  if (!row) return null
  const scopes = row.scopes.split(' ')
  if (!scopePermissions(scopes, 'granular')) return null
  return { ...row, ownerId: userIdSchema.parse(row.ownerId), scopes }
}

const checked = async <T>(result: PromiseLike<T>): Promise<T> => {
  try {
    return await result
  } catch {
    throw new ServiceUnavailableException('OAuth connections unavailable')
  }
}

export class ConnectionStore {
  private readonly db: Database['db']
  constructor(
    database: Database,
    private readonly clock?: () => number,
  ) {
    this.db = database.db
  }

  private now() {
    return this.clock
      ? sql`${this.clock()}`
      : sql`cast(round(unixepoch('subsec') * 1000) as integer)`
  }

  async issueIntent({ clientId, query }: Pick<Intent, 'clientId' | 'query'>) {
    const nonce = newNonce()
    await checked(
      this.db.batch([
        this.db.run(sql`INSERT INTO oauth_client_versions(client_id) VALUES (${clientId})
        ON CONFLICT(client_id) DO NOTHING`),
        this.db
          .run(sql`INSERT INTO oauth_intents(nonce_hash,client_id,client_version,signed_query,expires_at)
        SELECT ${digest(nonce)},client_id,version,${query},${this.now()}+${FIVE_MINUTES}
        FROM oauth_client_versions WHERE client_id=${clientId}`),
      ]),
    )
    return nonce
  }

  private validIntent(nonce: string) {
    return sql`nonce_hash=${digest(nonce)} AND expires_at>${this.now()}
      AND client_version=(SELECT version FROM oauth_client_versions
        WHERE client_id=oauth_intents.client_id)`
  }

  private async one<T>(query: SQL) {
    const [row] = await checked(this.db.all<T>(query))
    return row ?? null
  }

  readIntent(nonce: string) {
    return this.one<Intent>(sql`
      SELECT ${intentFields} FROM oauth_intents
      WHERE ${this.validIntent(nonce)} AND consumed_at IS NULL`)
  }

  consumeIntent(nonce: string) {
    return this.one<Intent>(sql`
      UPDATE oauth_intents SET consumed_at=${this.now()}
      WHERE ${this.validIntent(nonce)} AND consumed_at IS NULL
      RETURNING ${intentFields}`)
  }

  async retryIntent(nonce: string) {
    const next = newNonce()
    const updated = await this.one<{ rotated: number }>(sql`
      UPDATE oauth_intents SET nonce_hash=${digest(next)}, consumed_at=NULL
      WHERE ${this.validIntent(nonce)} AND consumed_at IS NOT NULL
      RETURNING 1 AS rotated`)
    return updated ? next : null
  }

  async approve({ nonce, ownerId, sub, scopes, authorizationCodeId, lifetime = '30d' }: Approval) {
    if (!sub || !scopePermissions(scopes, 'granular')) return null
    if (!(API_KEY_EXPIRES_IN as readonly string[]).includes(lifetime)) return null
    if (authorizationCodeId !== undefined && !/^[\w-]{43}$/.test(authorizationCodeId)) return null
    const grantId = randomUUID()
    const now = this.now()
    const [, pending] = await checked(
      this.db.batch([
        this.db.run(sql`
        INSERT INTO oauth_subjects(subject_hash,sub,authorization_code_id)
        SELECT ${digest(sub)},${sub},${authorizationCodeId ?? null}
        FROM oauth_intents WHERE ${this.validIntent(nonce)} AND consumed_at IS NOT NULL
          AND EXISTS (SELECT 1 FROM users WHERE id=${ownerId})
        ON CONFLICT DO NOTHING`),
        this.db.get<{ grantId: string } | undefined>(sql`
        INSERT INTO oauth_pending(
          owner_id,client_id,grant_id,sub,scopes,approved_at,expires_at,expected_revision,lifetime
        )
        SELECT ${ownerId},i.client_id,${grantId},${sub},${scopes.join(' ')},${now},${now}+${FIVE_MINUTES},
               coalesce(c.revision,0),${lifetime}
        FROM oauth_intents i LEFT JOIN oauth_connections c
          ON c.owner_id=${ownerId} AND c.client_id=i.client_id
        WHERE changes()=1 AND i.nonce_hash=${digest(nonce)}
        RETURNING grant_id AS grantId`),
        this.db.run(
          sql`DELETE FROM oauth_intents WHERE changes()=1 AND nonce_hash=${digest(nonce)}`,
        ),
      ]),
    )
    return pending?.grantId ?? null
  }

  private advanceVersion(clientId: SQL) {
    return this.db.run(sql`UPDATE oauth_client_versions SET version=version+1
      WHERE changes()=1 AND client_id=${clientId}`)
  }

  async activate(clientId: string, sub: string) {
    const [activated] = await checked(
      this.db.batch([
        this.db.get<GrantRow | undefined>(sql`
        INSERT INTO oauth_connections(
          owner_id,client_id,grant_id,sub,scopes,approved_at,expires_at,revision
        )
        SELECT p.owner_id,p.client_id,p.grant_id,p.sub,p.scopes,p.approved_at,
               CASE p.lifetime
                 WHEN '30d' THEN p.approved_at + ${30 * DAY_MS}
                 WHEN '90d' THEN p.approved_at + ${90 * DAY_MS}
                 WHEN '1y' THEN cast(strftime('%s', datetime(p.approved_at / 1000, 'unixepoch', '+1 year')) * 1000 AS integer) + (p.approved_at % 1000)
                 WHEN 'never' THEN NULL
               END,
               p.expected_revision+1
        FROM oauth_pending p
        JOIN users u ON u.id=p.owner_id
        LEFT JOIN oauth_connections c ON c.owner_id=p.owner_id AND c.client_id=p.client_id
        WHERE p.client_id=${clientId} AND p.sub=${sub} AND p.expires_at>${this.now()}
          AND coalesce(c.revision,0)=p.expected_revision
        ON CONFLICT(owner_id,client_id) DO UPDATE SET
          grant_id=excluded.grant_id, sub=excluded.sub, scopes=excluded.scopes,
          approved_at=excluded.approved_at, expires_at=excluded.expires_at,
          revision=excluded.revision, revoked_at=NULL
        RETURNING ${grantFields}`),
        this.advanceVersion(sql`${clientId}`),
        this.db.run(sql`DELETE FROM oauth_pending WHERE changes()=1 AND client_id=${clientId}
          AND owner_id=(SELECT owner_id FROM oauth_connections WHERE sub=${sub})`),
      ]),
    )
    return toConnection(activated)
  }

  async list(ownerId: UserId) {
    type Item = Pick<GrantRow, 'grantId' | 'clientId' | 'scopes' | 'expiresAt'> & {
      approvedAt: number
    }
    const rows = await checked(
      this.db.all<Item>(sql`
        SELECT grant_id AS grantId, client_id AS clientId, scopes,
               approved_at AS approvedAt, expires_at AS expiresAt
        FROM oauth_connections
        WHERE owner_id=${ownerId} AND revoked_at IS NULL AND sub IS NOT NULL
          AND (expires_at IS NULL OR expires_at>${this.now()})
        ORDER BY approved_at DESC, client_id`),
    )
    return rows.map(({ grantId, clientId, scopes, approvedAt, expiresAt }) =>
      connectionSummarySchema.parse({
        grantId,
        client: clientProfile(clientId)?.name,
        tools: grantedTools(scopes.split(' ')),
        offline: scopes.split(' ').includes('offline_access'),
        approvedAt: new Date(approvedAt).toISOString(),
        expiresAt: expiresAt === null ? null : new Date(expiresAt).toISOString(),
      }),
    )
  }

  async current(clientId: string, sub: string) {
    const row = await this.one<GrantRow>(sql`
      SELECT ${grantFields} FROM oauth_connections
      WHERE client_id=${clientId} AND sub=${sub} AND revoked_at IS NULL
        AND (expires_at IS NULL OR expires_at>${this.now()})
        AND EXISTS (SELECT 1 FROM users WHERE id=owner_id)`)
    return toConnection(row)
  }

  limitScopes(subjects: SQL, source: 'grant' | 'token') {
    const tables = [
      [sql.identifier('issuer_oauth_access_token'), sql`TRUE`],
      [sql.identifier('issuer_oauth_refresh_token'), sql`revoked IS NULL`],
    ] as const
    return tables.map(([table, live]) => {
      const grant = sql`c.sub=${table}.userId AND c.client_id=${table}.clientId`
      const scopes =
        source === 'token' ? sql`${table}.scopes` : sql`'["' || replace(c.scopes,' ','","') || '"]'`
      return this.db.run(sql`UPDATE ${table} SET scopes=(
          SELECT json_group_array(s.value) FROM oauth_connections c, json_each(${scopes}) s
          WHERE ${grant} AND instr(' ' || c.scopes || ' ', ' ' || s.value || ' ')>0)
        WHERE userId IN (${subjects}) AND ${live}
          AND EXISTS (SELECT 1 FROM oauth_connections c WHERE ${grant})`)
    })
  }

  async update(ownerId: UserId, grantId: string, tools: readonly McpOperation[]) {
    const owned = sql`owner_id=${ownerId} AND grant_id=${grantId}`
    const [updated] = await checked(
      this.db.batch([
        this.db.get<{ grantId: string } | undefined>(sql`
        UPDATE oauth_connections SET scopes=${tools.map(mcpScope).join(' ')} ||
          CASE WHEN instr(' ' || scopes || ' ', ' offline_access ')>0
            THEN ' offline_access' ELSE '' END
        WHERE ${owned} AND revoked_at IS NULL AND sub IS NOT NULL
          AND (expires_at IS NULL OR expires_at>${this.now()})
        RETURNING grant_id AS grantId`),
        ...this.limitScopes(sql`SELECT sub FROM oauth_connections WHERE ${owned}`, 'grant'),
      ]),
    )
    return Boolean(updated)
  }

  async disconnect(ownerId: UserId, grantId: string) {
    const [removed] = await checked(
      this.db.batch([
        this.db.get<{ clientId: string } | undefined>(sql`
        UPDATE oauth_connections SET sub=NULL, revision=revision+1, revoked_at=${this.now()}
        WHERE owner_id=${ownerId} AND grant_id=${grantId} AND revoked_at IS NULL
        RETURNING client_id AS clientId`),
        this.advanceVersion(
          sql`(SELECT client_id FROM oauth_connections WHERE grant_id=${grantId})`,
        ),
        this.db.run(sql`DELETE FROM oauth_pending WHERE changes()=1 AND owner_id=${ownerId}
        AND client_id=(SELECT client_id FROM oauth_connections WHERE grant_id=${grantId})`),
      ]),
    )
    return Boolean(removed)
  }

  async expire() {
    const now = this.now()
    const [, , expired] = await checked(
      this.db.batch([
        this.db.run(sql`DELETE FROM oauth_intents WHERE nonce_hash IN
        (SELECT nonce_hash FROM oauth_intents WHERE expires_at<=${now} LIMIT ${EXPIRY_BATCH})`),
        this.db.run(sql`DELETE FROM oauth_pending WHERE sub IN
        (SELECT sub FROM oauth_pending WHERE expires_at<=${now} LIMIT ${EXPIRY_BATCH})`),
        this.db.all<{
          ownerId: number
          grantId: string
        }>(sql`SELECT owner_id AS ownerId,grant_id AS grantId
        FROM oauth_connections WHERE revoked_at IS NULL AND expires_at IS NOT NULL
          AND expires_at<=${now} LIMIT ${EXPIRY_BATCH}`),
      ]),
    )
    for (const row of expired) await this.disconnect(userIdSchema.parse(row.ownerId), row.grantId)
  }
}
