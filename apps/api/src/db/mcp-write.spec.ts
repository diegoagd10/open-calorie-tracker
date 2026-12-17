import { randomUUID } from 'node:crypto'
import {
  BadRequestException,
  ForbiddenException,
  GoneException,
  NotFoundException,
} from '@nestjs/common'
import { MCP_OPERATIONS, MCP_SCOPES } from '@open-calorie-tracker/shared'
import { sql } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
import { type ApiKeyActor, type OAuthActor, userIdSchema } from '../auth/policy/actors.js'
import { FoodEntriesService } from '../food-entries/food-entries.service.js'
import { ServingSizesService } from '../serving-sizes/serving-sizes.service.js'
import { WeightGoalService } from '../settings/weight-goal/weight-goal.service.js'
import { WaterEntriesService } from '../water-entries/water-entries.service.js'
import { WeightEntriesService } from '../weight-entries/weight-entries.service.js'
import { Database } from './database.js'
import { apiKeys, deletedRequests, oauthClientVersions, oauthConnections, users } from './schema.js'

const userId = userIdSchema.parse(1)
const oauth: OAuthActor = {
  kind: 'oauth',
  userId,
  clientId: 'client',
  grantId: 'grant',
  permissions: MCP_SCOPES,
}
const key: ApiKeyActor = {
  kind: 'api-key',
  userId,
  keyId: 1,
  operations: MCP_OPERATIONS,
  scopes: [],
}
const apple = { name: 'Apple', calories: 52, quantity: 1, servingSize: '100 g' }
const weight = { weight: 170, timeZone: 'UTC' }

describe('MCP write authority at commit', () => {
  let database: Database
  let foods: FoodEntriesService
  let sizes: ServingSizesService
  let water: WaterEntriesService
  let weights: WeightEntriesService

  beforeEach(async () => {
    database = await Database.connect(':memory:', randomUUID())
    sizes = new ServingSizesService(database)
    foods = new FoodEntriesService(database, sizes)
    water = new WaterEntriesService(database)
    weights = new WeightEntriesService(database, new WeightGoalService(database))
    const { db } = database
    await db.insert(users).values({ id: userId, username: 'ana' })
    await db.insert(oauthClientVersions).values({ clientId: oauth.clientId })
    await db.insert(oauthConnections).values({
      ownerId: userId,
      grantId: oauth.grantId,
      clientId: oauth.clientId,
      sub: 'sub',
      scopes: MCP_SCOPES.join(' '),
      approvedAt: new Date(),
      expiresAt: new Date(Date.now() + 60000),
      revision: 1,
    })
    await db.insert(apiKeys).values({
      id: 1,
      userId,
      name: 'MCP',
      keyHash: 'hash',
      encryptedKey: 'cipher',
      preview: 'key',
      createdAt: new Date(),
      mcpOperations: MCP_OPERATIONS.join(' '),
    })
  })

  afterEach(() => database.close())

  it.each([oauth, key])('keeps retries and edits atomic for $kind', async (actor) => {
    const input = { ...apple, requestId: randomUUID() }
    const food = await foods.append(actor, input)
    expect(await foods.append(actor, { ...input, servingSize: 'retry' })).toEqual(food)
    await expect(
      foods.replace(actor, food.id + 1, { ...apple, servingSize: 'missing' }),
    ).rejects.toThrow(NotFoundException)
    expect(await sizes.list(userId)).toEqual([{ id: 1, name: '100 g' }])
    expect(
      await foods.replace(actor, food.id, { ...apple, servingSize: 'cup', quantity: 2 }),
    ).toMatchObject({
      id: food.id,
      servingSize: 'cup',
      calories: 104,
      loggedAt: food.loggedAt,
    })
    await foods.remove(actor, food.id)
    await expect(foods.append(actor, { ...input, servingSize: 'deleted' })).rejects.toThrow(
      GoneException,
    )
    expect(await sizes.list(userId)).toHaveLength(2)
    const glass = { amount: 8, requestId: randomUUID() }
    const entry = await water.create(actor, glass)
    expect(await water.create(actor, { ...glass, amount: 10 })).toEqual(entry)
    await water.update(actor, entry.id, { amount: 4 })
    expect(await water.find(userId, entry.id)).toMatchObject({ amount: 4 })
    await water.remove(actor, entry.id)
    await expect(water.create(actor, glass)).rejects.toThrow(GoneException)
    await weights.log(actor, weight)
    expect((await weights.history(userId, {})).entries).toMatchObject([{ weight: 170 }])
    expect((await sizes.findOrCreate(actor, { name: 'Cup' })).created).toBe(false)
  })

  it.each([oauth, key])(
    'rejects a stale $kind permission for each operation, including saved replies',
    async (actor) => {
      const food = { ...apple, requestId: randomUUID() }
      const entry = await foods.append(actor, food)
      const glass = { amount: 8, requestId: randomUUID() }
      const drink = await water.create(actor, glass)
      if (actor.kind === 'oauth')
        await database.db
          .update(oauthConnections)
          .set({ scopes: 'mcp:get_water_entry mcp:log_food_extra' })
      else
        await database.db.update(apiKeys).set({ mcpOperations: 'get_water_entry log_food_extra' })
      const edit = { ...apple, servingSize: 'cup' }
      for (const write of [
        () => foods.append(actor, food),
        () => foods.append(actor, { ...edit, requestId: randomUUID() }),
        () => foods.replace(actor, entry.id, edit),
        () => foods.remove(actor, entry.id),
        () => water.create(actor, glass),
        () => water.create(actor, { amount: 16 }),
        () => water.update(actor, drink.id, { amount: 4 }),
        () => water.remove(actor, drink.id),
        () => weights.log(actor, weight),
        () => sizes.findOrCreate(actor, { name: 'cup' }),
      ])
        await expect(write()).rejects.toThrow(ForbiddenException)
      expect(await foods.find(userId, entry.id)).toMatchObject(apple)
      expect(await water.find(userId, drink.id)).toMatchObject({ amount: 8 })
      expect(await sizes.list(userId)).toHaveLength(1)
      expect((await weights.history(userId, {})).entries).toEqual([])
      expect(await database.db.select().from(deletedRequests)).toEqual([])
    },
  )

  it('allows a serving size within a food log without granting separate creation', async () => {
    const actor: OAuthActor = { ...oauth, permissions: ['mcp:log_food'] }
    await database.db.update(oauthConnections).set({ scopes: 'mcp:log_food' })
    await expect(sizes.findOrCreate(actor, { name: 'cup' })).rejects.toThrow(ForbiddenException)
    await foods.append(actor, { ...apple, requestId: randomUUID() })
    expect(await sizes.list(userId)).toEqual([{ id: 1, name: '100 g' }])
  })

  it('requires the operation on the token and a live matching key', async () => {
    for (const actor of [
      { ...key, operations: ['log_food'] as const },
      { ...oauth, permissions: ['mcp:log_food'] as const },
      { ...key, keyId: 2 },
      { ...key, userId: userIdSchema.parse(2) },
    ])
      await expect(weights.log(actor, weight)).rejects.toThrow(ForbiddenException)
    await database.db.update(apiKeys).set({ expiresAt: new Date(0) })
    await expect(weights.log(key, weight)).rejects.toThrow(ForbiddenException)
    await database.db.delete(apiKeys)
    await expect(weights.log(key, weight)).rejects.toThrow(ForbiddenException)
    expect((await weights.history(userId, {})).entries).toEqual([])
  })

  it('rolls back an edit if the grant expires while creating a serving size', async () => {
    const entry = await foods.append(oauth, { ...apple, requestId: randomUUID() })
    await database.db.run(sql`CREATE TRIGGER expire_grant AFTER INSERT ON serving_size_keys
      BEGIN UPDATE oauth_connections SET expires_at=0; END`)
    await expect(foods.replace(oauth, entry.id, { ...apple, servingSize: 'cup' })).rejects.toThrow()
    expect(await foods.find(userId, entry.id)).toMatchObject(apple)
    expect(await sizes.list(userId)).toHaveLength(1)
  })

  it('requires a request ID for granular food logs while legacy keys can omit it', async () => {
    for (const actor of [oauth, key])
      await expect(foods.append(actor, apple)).rejects.toThrow(BadRequestException)
    expect(await sizes.list(userId)).toEqual([])
    const legacy: ApiKeyActor = {
      kind: 'api-key',
      userId,
      scopes: ['food-entries:write', 'serving-sizes:write'],
    }
    const food = await foods.append(legacy, apple)
    expect(await foods.find(userId, food.id)).toMatchObject(apple)
  })

  it('rolls back a deletion and its retry marker if a key expires mid-write', async () => {
    const glass = { amount: 8, requestId: randomUUID() }
    const entry = await water.create(key, glass)
    await database.db.run(sql`CREATE TRIGGER expire_key AFTER INSERT ON deleted_requests
      BEGIN UPDATE api_keys SET expires_at=0; END`)
    await expect(water.remove(key, entry.id)).rejects.toThrow(ForbiddenException)
    expect(await water.find(userId, entry.id)).toMatchObject({ amount: 8 })
    expect(await database.db.select().from(deletedRequests)).toEqual([])
  })
})
