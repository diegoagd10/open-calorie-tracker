import type { LibSQLDatabase } from 'drizzle-orm/libsql'
import type { AuthService } from './auth.model'
import type * as schema from './schema'

export function lazy<T extends AuthService | LibSQLDatabase<typeof schema>>(
  initialize: () => Promise<T>,
): () => Promise<T> {
  let pending: Promise<T> | undefined
  return () => (pending ??= initialize())
}
