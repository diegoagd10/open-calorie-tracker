import { randomBytes, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
import { Database } from '../../../db/database.js'
import { seedUser } from '../../../db/seed.js'
import { userIdSchema, type UserId } from '../../policy/actors.js'
import { profiles } from '../clients.js'
import { ConnectionStore } from './store.js'

const owner = userIdSchema.parse(1)
const other = userIdSchema.parse(2)
const [first, second] = profiles
const day = 86_400_000
const read = ['meals:read']
const append = ['meals:read', 'meals:append', 'offline_access']

describe('Settings connections', () => {
  let db: Database
  let store: ConnectionStore
  let now: number
  beforeEach(async () => {
    now = Date.now()
    db = await Database.connect(':memory:', randomBytes(32).toString('hex'))
    store = new ConnectionStore(db, () => now)
    for (const username of ['ana', 'bob']) await seedUser(db, { username, password: randomUUID() })
  })
  afterEach(() => db.close())
  const grant = async (clientId: string, ownerId: UserId, scopes: string[] = read) => {
    const sub = randomUUID()
    const nonce = await store.issueIntent({ clientId, query: randomUUID() })
    await store.consumeIntent(nonce)
    const grantId = await store.approve({ nonce, ownerId, sub, scopes })
    if (!grantId) throw new Error('Approval failed')
    return { grantId, activate: () => store.activate(clientId, sub) }
  }

  it('lists only active grants for this owner, without client URLs, subjects or internal versions', async () => {
    const former = await grant(first.id, owner)
    await former.activate()
    const mine = await grant(first.id, owner, append)
    await mine.activate()
    const pending = await grant(second.id, owner)
    await (await grant(first.id, other)).activate()
    expect(await store.list(owner)).toStrictEqual([
      {
        grantId: mine.grantId,
        client: first.name,
        tools: ['get_meals', 'get_food_entry', 'log_food'],
        offline: true,
        approvedAt: new Date(now).toISOString(),
        expiresAt: new Date(now + 30 * day).toISOString(),
      },
    ])
    await pending.activate()
    expect(await store.list(owner)).toHaveLength(2)
    await store.disconnect(owner, mine.grantId)
    expect(await store.list(owner)).toMatchObject([
      { client: second.name, grantId: pending.grantId },
    ])
  })

  it('hides expired approvals at the exact recorded deadline', async () => {
    const grantA = await grant(first.id, owner)
    await grantA.activate()
    now += 30 * day - 1
    expect(await store.list(owner)).toHaveLength(1)
    now++
    expect(await store.list(owner)).toStrictEqual([])
  })
})
