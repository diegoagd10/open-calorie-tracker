import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sql } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
import { ConnectionStore } from '../auth/oauth/connections/store.js'
import { type OAuthActor, userIdSchema } from '../auth/policy/actors.js'
import { Database } from '../db/database.js'
import { seedUser } from '../db/seed.js'
import { ServingSizesService } from '../serving-sizes/serving-sizes.service.js'
import { FoodEntriesService } from './food-entries.service.js'

const owner = userIdSchema.parse(1)
const other = userIdSchema.parse(2)
const clientId = 'https://claude.ai/oauth/mcp-oauth-client-metadata'
const input = () => ({
  requestId: randomUUID(),
  name: 'Fruit',
  servingSize: 'Café Bowl',
  quantity: 2,
  calories: 80,
  protein: 1,
  carbohydrate: 2,
  fat: 3,
  fiber: 4,
  sugar: 5,
  sodium: 6,
  loggedAt: '2026-10-26T08:00:00-05:00',
})

describe('delegated food submission on two SQLite connections', () => {
  let folder: string
  let a: Database
  let b: Database
  let first: FoodEntriesService
  let second: FoodEntriesService
  let connections: ConnectionStore
  let actor: OAuthActor
  const connect = async (userId = owner): Promise<OAuthActor> => {
    const nonce = await connections.issueIntent({ clientId, query: randomUUID() })
    const sub = randomUUID()
    const permissions = ['meals:read', 'meals:append'] as const
    await connections.consumeIntent(nonce)
    const grantId = await connections.approve({ nonce, ownerId: userId, sub, scopes: permissions })
    if (!grantId || !(await connections.activate(clientId, sub))) throw new Error('Approval failed')
    return { kind: 'oauth', userId, clientId, grantId, permissions }
  }
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'oct-append-'))
    const url = 'file:' + join(folder, 'private.db')
    const secret = randomBytes(32).toString('hex')
    a = await Database.connect(url, secret)
    await seedUser(a, { username: 'ana', password: randomUUID() })
    await seedUser(a, { username: 'bob', password: randomUUID() })
    b = await Database.connect(url, secret)
    first = new FoodEntriesService(a, new ServingSizesService(a))
    second = new FoodEntriesService(b, new ServingSizesService(b))
    connections = new ConnectionStore(b)
    actor = await connect()
  })
  afterEach(async () => {
    a.close()
    b.close()
    await rm(folder, { recursive: true, force: true })
  })

  const counts = () =>
    a.db.get(sql`SELECT
      (SELECT count(*) FROM food_entries) AS foods,
      (SELECT count(*) FROM serving_sizes) AS sizes,
      (SELECT count(*) FROM serving_size_keys) AS keys`)
  const none = { foods: 0, sizes: 0, keys: 0 }
  const once = { foods: 1, sizes: 1, keys: 1 }

  it('commits one entry and one size even if a concurrent retry changes both', async () => {
    const food = input()
    const [one, two] = await Promise.all([
      first.append(actor, food),
      second.append(actor, { ...food, servingSize: 'plate', calories: 10 }),
    ])
    expect(one).toEqual(two)
    expect(await first.append(actor, { ...food, servingSize: 'lost response' })).toEqual(one)
    expect(await counts()).toEqual(once)
    await second.remove(owner, one.id)
    await expect(first.append(actor, { ...food, servingSize: 'after delete' })).rejects.toThrow()
    expect(await counts()).toEqual({ ...once, foods: 0 })
  })

  it('shares normalized serving sizes and diary request IDs only within their owner', async () => {
    const food = input()
    const one = await first.append(actor, food)
    expect(one).toMatchObject({
      loggedAt: '2026-10-26T13:00:00.000Z',
      name: 'Fruit',
      quantity: 2,
      calories: 160,
      protein: 2,
      carbohydrate: 4,
      fat: 6,
      fiber: 8,
      sugar: 10,
      sodium: 12,
      perServing: {
        calories: 80,
        protein: 1,
        carbohydrate: 2,
        fat: 3,
        fiber: 4,
        sugar: 5,
        sodium: 6,
      },
    })
    const size = (await first.find(owner, one.id)).servingSizeId
    const prior = input()
    const previous = await first.create(owner, { ...prior, servingSizeId: size })
    const sameSize = await second.append(actor, { ...input(), servingSize: 'cafe\u0301  BOWL' })
    expect(sameSize.servingSize).toBe('Café Bowl')
    expect(await first.append(actor, { ...prior, servingSize: 'plate' })).toEqual(previous)
    const independent = await second.append(await connect(other), food)
    expect(independent.id).not.toBe(one.id)
    expect(await counts()).toEqual({ foods: 4, sizes: 2, keys: 2 })
  })

  it('denies a mismatched actor or narrower token before making any changes', async () => {
    for (const invalid of [
      { ...actor, userId: other },
      { ...actor, clientId: 'other' },
      { ...actor, permissions: ['meals:read'] as const },
      { ...actor, permissions: ['meals:append'] as const },
    ])
      await expect(first.append(invalid, input())).rejects.toThrow()
    expect(await counts()).toEqual(none)
  })

  it.each(['disconnect', 'replace', 'expire', 'reduce'])(
    'checks a delayed call and a saved reply after %s',
    async (change) => {
      const food = input()
      await first.append(actor, food)
      if (change === 'disconnect') await connections.disconnect(owner, actor.grantId)
      if (change === 'replace') await connect()
      if (change === 'expire') await b.db.run(sql`UPDATE oauth_connections SET expires_at=0`)
      if (change === 'reduce') await b.db.run(sql`UPDATE oauth_connections SET scopes='meals:read'`)
      await expect(first.append(actor, food)).rejects.toThrow()
      await expect(first.append(actor, { ...input(), servingSize: 'plate' })).rejects.toThrow()
      expect(await counts()).toEqual(once)
    },
  )

  it.each(['serving_sizes', 'serving_size_keys'])(
    'rolls back a new serving size when permission lapses after inserting %s',
    async (table) => {
      await b.db.run(sql`CREATE TRIGGER expire_grant AFTER INSERT ON ${sql.identifier(table)}
        BEGIN UPDATE oauth_connections SET expires_at=0; END`)
      await expect(first.append(actor, input())).rejects.toThrow()
      expect(await counts()).toEqual(none)
    },
  )

  it('rolls back a new serving size and its key if the entry cannot be saved', async () => {
    await b.db.run(sql`CREATE TRIGGER reject_entry BEFORE INSERT ON food_entries
        BEGIN SELECT RAISE(ABORT,'unavailable'); END`)
    await expect(first.append(actor, input())).rejects.toThrow()
    expect(await counts()).toEqual(none)
  })
})
