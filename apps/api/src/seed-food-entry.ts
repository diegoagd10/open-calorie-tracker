import { existsSync } from 'node:fs'
import { z } from 'zod'
import { Database } from './db/database.js'
import { seedFoodEntry } from './db/seed.js'

const envSchema = z.object({
  NODE_ENV: z.string().optional(),
  DATABASE_URL: z.string().min(1),
})

const amount = z.number().min(0)

const entrySchema = z.strictObject({
  username: z.string().min(1),
  loggedAt: z.iso.datetime({ offset: true }).optional(),
  name: z.string().min(1),
  servingSize: z.string().min(1),
  quantity: z.number().positive(),
  calories: amount,
  protein: amount.nullish(),
  carbohydrate: amount.nullish(),
  fat: amount.nullish(),
  fiber: amount.nullish(),
  sugar: amount.nullish(),
  sodium: amount.nullish(),
})

if (existsSync('.env')) process.loadEnvFile('.env')

const env = envSchema.parse(process.env)
if (env.NODE_ENV === 'production') throw new Error('Refusing to seed a production database')

const { loggedAt, ...entry } = entrySchema.parse(JSON.parse(process.argv[2] ?? ''))
const database = await Database.connect(env.DATABASE_URL)
await seedFoodEntry(database, {
  ...entry,
  loggedAt: loggedAt === undefined ? new Date() : new Date(loggedAt),
})
database.close()
console.log(`Seeded food entry "${entry.name}" for "${entry.username}"`)
