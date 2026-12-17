import { LibsqlBatchError } from '@libsql/client'
import { ForbiddenException } from '@nestjs/common'
import { type MCP_PERMISSIONS, type McpOperation } from '@open-calorie-tracker/shared'
import { type SQL, sql } from 'drizzle-orm'
import type { BatchItem, BatchResponse } from 'drizzle-orm/batch'
import type { Database } from '../../db/database.js'
import { operationsFor, requiredScopes } from './delegated.js'
import type { McpActor } from './actors.js'

export type Writer = number | McpActor
type WriteOperation = {
  [K in McpOperation]: (typeof MCP_PERMISSIONS)[K]['action'] extends 'view' ? never : K
}[McpOperation]

export const writeAccess = (actor: Writer, operation: WriteOperation) => {
  if (typeof actor === 'number') return { userId: actor }
  if (!operationsFor(actor).includes(operation)) throw new ForbiddenException()
  const { userId } = actor
  if (actor.kind === 'api-key') {
    if (!actor.operations) return { userId }
    const grant = sql`EXISTS (
      SELECT 1 FROM api_keys k JOIN users u ON u.id=k.user_id
      WHERE k.user_id=${userId} AND k.id=${actor.keyId}
        AND (k.expires_at IS NULL OR k.expires_at > unixepoch('subsec') * 1000)
        AND instr(' ' || k.mcp_operations || ' ', ${' ' + operation + ' '}) > 0
    )`
    return { userId, grant }
  }

  const permission = sql.join(
    requiredScopes(actor, operation).map(
      (scope) => sql`instr(' ' || c.scopes || ' ', ${' ' + scope + ' '}) > 0`,
    ),
    sql` AND `,
  )
  const grant = sql`EXISTS (
    SELECT 1 FROM oauth_connections c JOIN users u ON u.id=c.owner_id
    WHERE c.owner_id=${userId} AND c.client_id=${actor.clientId} AND c.grant_id=${actor.grantId}
      AND c.sub IS NOT NULL AND c.revoked_at IS NULL
      AND (c.expires_at IS NULL OR c.expires_at > unixepoch('subsec') * 1000)
      AND ${permission}
  )`
  return { userId, grant }
}

type Statement = BatchItem<'sqlite'>

// oxlint-disable-next-line local/no-comments
/**
 * SQLite only allows RAISE in triggers. A failed CHECK aborts the entire batch instead.
 * The connection-local table stays empty. Check again before commit in case the grant
 * expired during a multi-statement write, including a serving size or a delete marker.
 */
export const writeBatch = async <const T extends readonly [Statement, ...Statement[]]>(
  db: Database['db'],
  grant: SQL | undefined,
  statements: T,
): Promise<BatchResponse<T>> => {
  if (grant === undefined) return db.batch(statements)
  const check = db.run(sql`INSERT INTO temp.mcp_write SELECT 0 WHERE NOT ${grant}`)
  try {
    const results = await db.batch([
      db.run(sql`CREATE TEMP TABLE IF NOT EXISTS mcp_write (
        allowed INTEGER CONSTRAINT active_mcp_grant CHECK (allowed)
      )`),
      check,
      ...statements,
      check,
    ])
    return results.slice(2, -1) as BatchResponse<T>
  } catch (error) {
    if (
      error instanceof LibsqlBatchError &&
      error.extendedCode === 'SQLITE_CONSTRAINT_CHECK' &&
      (error.statementIndex === 1 || error.statementIndex === statements.length + 2)
    )
      throw new ForbiddenException()
    throw error
  }
}
