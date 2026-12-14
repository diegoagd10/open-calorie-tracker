import { sql } from 'drizzle-orm'
import type { AppConfig } from '../src/config/config.js'
import type { Database } from '../src/db/database.js'

export const rehearseCutover = async (db: Database['db'], _config: AppConfig, _fault?: string) => {
  await db.run(sql`ALTER TABLE users DROP COLUMN password_hash`)
  await db.run(sql`
    CREATE TRIGGER first_signup BEFORE INSERT ON users
    WHEN NEW.email='owner@oct.invalid' AND EXISTS(SELECT 1 FROM users)
    BEGIN SELECT RAISE(ABORT,'owner_exists'); END
  `)
}
