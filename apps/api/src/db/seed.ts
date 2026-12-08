import {
  type ApiKeyCreateInput,
  type DailyGoalsUpdate,
  apiKeyCreateSchema,
  dailyGoalsUpdateSchema,
  newUserSchema,
  servingSizeSchema,
} from '@open-calorie-tracker/shared'
import { eq } from 'drizzle-orm'
import { hashPassword } from '../auth/password.js'
import { sourceIdOf } from '../food-entries/food-entries.service.js'
import { ServingSizesService } from '../serving-sizes/serving-sizes.service.js'
import { ApiKeysService } from '../settings/api-keys/api-keys.service.js'
import { DailyGoalsService } from '../settings/daily-goals/daily-goals.service.js'
import { normalizeUsername } from '../users/users.service.js'
import type { Database } from './database.js'
import { type FoodSource, apiKeys, foodEntries, users, waterEntries } from './schema.js'

export type SeedUser = { username: string; password: string }

const parseOrThrow = <T>(
  result: { success: true; data: T } | { success: false; error: { issues: { message: string }[] } },
) => {
  if (!result.success) {
    throw new Error(result.error.issues.map((issue) => issue.message).join('\n'))
  }
  return result.data
}

export const seedUser = async (database: Database, user: SeedUser) => {
  const parsed = parseOrThrow(newUserSchema.safeParse(user))

  const username = normalizeUsername(parsed.username)
  const passwordHash = await hashPassword(parsed.password)
  await database.db
    .insert(users)
    .values({ username, passwordHash })
    .onConflictDoUpdate({ target: users.username, set: { passwordHash } })
}

type ForUser<T> = Omit<T, 'id' | 'userId'> & { username: string }

export type SeedFoodEntry = ForUser<
  Omit<typeof foodEntries.$inferInsert, 'servingSizeId' | 'sourceId'>
> & { servingSize: string; source?: FoodSource }
export type SeedWaterEntry = ForUser<typeof waterEntries.$inferInsert>

const userIdOf = async (database: Database, username: string) => {
  const user = await database.db.query.users.findFirst({
    where: eq(users.username, normalizeUsername(username)),
  })
  if (user === undefined) throw new Error(`No user named "${username}"`)
  return user.id
}

export const seedFoodEntry = async (
  database: Database,
  { username, servingSize, source = 'manual', ...entry }: SeedFoodEntry,
) => {
  const input = parseOrThrow(servingSizeSchema.safeParse({ name: servingSize }))
  const userId = await userIdOf(database, username)
  const { servingSize: stored } = await new ServingSizesService(database).findOrCreate(
    userId,
    input,
  )
  const perServing = (total: number | null | undefined) =>
    total === null || total === undefined ? total : total / entry.quantity
  await database.db.insert(foodEntries).values({
    ...entry,
    calories: entry.calories / entry.quantity,
    protein: perServing(entry.protein),
    carbohydrate: perServing(entry.carbohydrate),
    fat: perServing(entry.fat),
    fiber: perServing(entry.fiber),
    sugar: perServing(entry.sugar),
    sodium: perServing(entry.sodium),
    userId,
    servingSizeId: stored.id,
    sourceId: sourceIdOf(source),
  })
}

export const seedWaterEntry = async (
  database: Database,
  { username, ...entry }: SeedWaterEntry,
) => {
  await database.db
    .insert(waterEntries)
    .values({ ...entry, userId: await userIdOf(database, username) })
}

export const seedDailyGoals = async (
  database: Database,
  { username, ...goals }: DailyGoalsUpdate & { username: string },
) => {
  const changes = parseOrThrow(dailyGoalsUpdateSchema.safeParse(goals))
  await new DailyGoalsService(database).update(await userIdOf(database, username), changes)
}

export type SeedApiKey = ApiKeyCreateInput & {
  username: string
  createdAt?: Date
  lastUsedAt?: Date | null
}

export const seedApiKey = async (
  database: Database,
  { username, createdAt, lastUsedAt = null, ...input }: SeedApiKey,
  apiKeySecret: string,
) => {
  const parsed = parseOrThrow(apiKeyCreateSchema.safeParse(input))
  const userId = await userIdOf(database, username)
  const created = await new ApiKeysService(database, apiKeySecret).create(userId, parsed, createdAt)
  if (lastUsedAt === null) return created
  await database.db.update(apiKeys).set({ lastUsedAt }).where(eq(apiKeys.id, created.id))
  return { ...created, lastUsedAt: lastUsedAt.toISOString() }
}
