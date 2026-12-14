import { existsSync } from 'node:fs'
import { z } from 'zod'
import { Database } from './db/database.js'
import { resetNativeUsers } from './auth/web/better-auth/maintenance.js'

const envSchema = z.object({
  NODE_ENV: z.string().optional(),
  DATABASE_URL: z.string().min(1),
})

if (existsSync('.env')) process.loadEnvFile('.env')

const env = envSchema.parse(process.env)
if (env.NODE_ENV === 'production') throw new Error('Refusing to reset a production database')

const database = await Database.connect(env.DATABASE_URL)
try {
  await resetNativeUsers(database, database.identity.secret)
} finally {
  database.close()
}
console.log('Deleted every user')
