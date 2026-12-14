import { sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { webUserColumns } from './schema.js'

export const manualUsers = sqliteTable('users', {
  ...webUserColumns(),
  passwordHash: text('password_hash').notNull(),
})
