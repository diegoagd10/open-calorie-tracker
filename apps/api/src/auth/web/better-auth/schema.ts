import { sqliteTable } from 'drizzle-orm/sqlite-core'
import { webAccounts, webSessions, webUserColumns, webVerifications } from '../../../db/schema.js'

export const webSchema = {
  user: sqliteTable('users', webUserColumns()),
  account: webAccounts,
  session: webSessions,
  verification: webVerifications,
}
