import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sql } from 'drizzle-orm'
import { apiKeyExpiresAt } from '@open-calorie-tracker/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
import { Database } from '../../../db/database.js'
import { seedUser } from '../../../db/seed.js'
import { userIdSchema } from '../../policy/actors.js'
import { ConnectionStore } from './store.js'

const primary = 'https://claude.ai/oauth/mcp-oauth-client-metadata'
const secondary = 'https://chatgpt.com/oauth/client.json'
const owner = userIdSchema.parse(1)
const other = userIdSchema.parse(2)
const read = ['meals:read']
const both = ['meals:read', 'meals:append', 'offline_access']
const fiveMinutes = 300_000
const thirtyDays = 30 * 24 * 60 * 60 * 1000

describe('durable connection lifetimes on two SQLite connections', () => {
  let dir: string
  let url: string
  let secret: string
  let a: Database
  let b: Database
  let first: ConnectionStore
  let second: ConnectionStore
  let now: number
  const clock = () => now

  beforeEach(async () => {
    now = Date.now()
    dir = await mkdtemp(join(tmpdir(), 'oct-connections-'))
    url = `file:${join(dir, 'isolated.db')}`
    secret = randomBytes(32).toString('hex')
    a = await Database.connect(url, secret)
    await seedUser(a, { username: 'ana', password: randomUUID() })
    await seedUser(a, { username: 'bob', password: randomUUID() })
    b = await Database.connect(url, secret)
    first = new ConnectionStore(a, clock)
    second = new ConnectionStore(b, clock)
  })

  afterEach(async () => {
    a.close()
    b.close()
    await rm(dir, { recursive: true, force: true })
  })

  const request = async (clientId = primary) => {
    const query = randomUUID()
    const nonce = await first.issueIntent({ clientId, query })
    return { clientId, query, nonce }
  }

  const pending = async (ownerId = owner, clientId = primary, scopes = read) => {
    const { nonce } = await request(clientId)
    const sub = randomUUID()
    expect(Boolean(await first.consumeIntent(nonce))).toBe(true)
    const grantId = await second.approve({ nonce, ownerId, sub, scopes })
    if (!grantId) throw new Error('Expected approval')
    return { grantId, ownerId, sub, clientId, scopes }
  }

  const connect = async (ownerId = owner, clientId = primary, scopes = read) => {
    const approved = await pending(ownerId, clientId, scopes)
    const active = await first.activate(clientId, approved.sub)
    expect(active).toMatchObject(approved)
    return approved
  }

  it('allows a single consumption, hides the nonce and admits approval once after consumption', async () => {
    const { nonce, query, clientId } = await request()
    const [stored] = await a.db.all<{ nonce_hash: string }>(
      sql`SELECT nonce_hash FROM oauth_intents`,
    )
    expect(stored?.nonce_hash === nonce).toBe(false)
    expect(await second.readIntent(nonce)).toEqual({
      query,
      clientId,
      expiresAt: now + fiveMinutes,
    })
    const input = { nonce, ownerId: owner, sub: randomUUID(), scopes: read }
    expect(await first.approve(input)).toBeNull()
    const attempts = await Promise.all([first.consumeIntent(nonce), second.consumeIntent(nonce)])
    expect(attempts.filter(Boolean)).toHaveLength(1)
    expect(await first.readIntent(nonce)).toBeNull()
    const grants = await Promise.all([
      first.approve(input),
      second.approve({ ...input, sub: randomUUID() }),
    ])
    expect(grants.filter(Boolean)).toHaveLength(1)
    expect(await second.retryIntent(nonce)).toBeNull()
    expect(await first.current(clientId, input.sub)).toBeNull()
  })

  it('rotates a retry once and retains only the original time remaining', async () => {
    const { nonce, query, clientId } = await request()
    const expiresAt = now + fiveMinutes
    expect(await second.retryIntent(nonce)).toBeNull()
    await first.consumeIntent(nonce)
    now = expiresAt - 1
    const retries = await Promise.all([first.retryIntent(nonce), second.retryIntent(nonce)])
    const next = retries.find((value) => value !== null)
    if (!next) throw new Error('Expected retry')
    expect(retries.filter(Boolean)).toHaveLength(1)
    expect(next === nonce).toBe(false)
    expect(await first.readIntent(next)).toEqual({ clientId, query, expiresAt })
    now = expiresAt
    expect(await first.readIntent(next)).toBeNull()
    expect(await second.consumeIntent(next)).toBeNull()
  })

  it('invalidates a stale intent on a client change without affecting a different owner or client', async () => {
    const original = await connect()
    const stale = await request()
    const unrelated = await request(secondary)
    await first.consumeIntent(stale.nonce)
    await first.consumeIntent(unrelated.nonce)
    const elsewhere = await connect(other)
    const input = { ownerId: owner, sub: randomUUID(), scopes: read }
    expect(await second.approve({ ...input, nonce: stale.nonce })).toBeNull()
    expect(await second.approve({ ...input, nonce: unrelated.nonce })).toBeTruthy()
    expect(await second.current(primary, original.sub)).toMatchObject(original)
    expect(await first.current(primary, elsewhere.sub)).toMatchObject(elsewhere)
  })

  it('leaves an existing connection intact on code expiry and checks the absolute grant deadline', async () => {
    const start = now
    const approved = await pending()
    now += fiveMinutes - 1
    const active = await first.activate(primary, approved.sub)
    expect(active?.expiresAt).toBe(start + thirtyDays)
    const expired = await pending()
    now += fiveMinutes
    const [tooLate] = await Promise.all([second.activate(primary, expired.sub), first.expire()])
    expect(tooLate).toBeNull()
    expect(await first.current(primary, approved.sub)).toMatchObject(approved)
    now = start + thirtyDays
    expect(await second.current(primary, approved.sub)).toBeNull()
    await Promise.all([first.expire(), second.expire()])
    now--
    expect(await first.current(primary, approved.sub)).toBeNull()
    expect(await first.activate(primary, expired.sub)).toBeNull()
  })

  it('activates at most one replacement per revision, preserves other grants and never revives a retired subject', async () => {
    const original = await connect()
    const anotherClient = await connect(owner, secondary)
    const anotherOwner = await connect(other)
    const candidate = await pending(owner, primary, both)
    const competitor = await pending()
    expect(await first.activate(secondary, candidate.sub)).toBeNull()
    expect(await first.current(primary, original.sub)).toMatchObject(original)
    const changed = await Promise.all([
      first.activate(primary, candidate.sub),
      second.activate(primary, competitor.sub),
    ])
    expect(changed.filter(Boolean)).toHaveLength(1)
    const winner = changed.find(Boolean)
    if (!winner) throw new Error('Expected one replacement')
    expect(winner.revision).toBe(2)
    expect(await second.disconnect(owner, original.grantId)).toBe(false)
    expect(await second.disconnect(other, winner.grantId)).toBe(false)
    expect(await second.activate(primary, candidate.sub)).toBeNull()
    expect(await second.activate(primary, competitor.sub)).toBeNull()
    b.close()
    b = await Database.connect(url, secret)
    second = new ConnectionStore(b, clock)
    expect(await second.current(primary, original.sub)).toBeNull()
    expect(await second.current(primary, winner.sub)).toEqual(winner)
    expect(await second.current(secondary, anotherClient.sub)).toMatchObject(anotherClient)
    expect(await second.current(primary, anotherOwner.sub)).toMatchObject(anotherOwner)
    const { nonce } = await request()
    await first.consumeIntent(nonce)
    expect(
      await second.approve({ nonce, ownerId: owner, sub: original.sub, scopes: read }),
    ).toBeNull()
    expect(await first.current(primary, original.sub)).toBeNull()
  })

  it('orders simultaneous disconnect and replacement by their conditional writes', async () => {
    const original = await connect()
    const candidate = await pending()
    const [revoked, active] = await Promise.all([
      second.disconnect(owner, original.grantId),
      first.activate(primary, candidate.sub),
    ])
    expect(Number(revoked) + Number(active !== null)).toBe(1)
    expect(await first.current(primary, original.sub)).toBeNull()
    expect(await second.disconnect(owner, original.grantId)).toBe(false)
    expect(await first.current(primary, candidate.sub)).toEqual(active)
    expect(await first.activate(primary, candidate.sub)).toBeNull()
    const latest = await connect()
    expect((await first.current(primary, latest.sub))?.revision).toBe(3)
  })

  it('keeps a replacement only if it wins an expiry race and rejects the competing approval on restart', async () => {
    const original = await connect()
    now += thirtyDays - 1
    const replacement = await pending()
    now++
    const [active] = await Promise.all([first.activate(primary, replacement.sub), second.expire()])
    expect(await second.current(primary, original.sub)).toBeNull()
    expect(await second.current(primary, replacement.sub)).toEqual(active)
    expect(await second.activate(primary, replacement.sub)).toBeNull()
    expect(await second.disconnect(owner, original.grantId)).toBe(false)
    a.close()
    a = await Database.connect(url, secret)
    first = new ConnectionStore(a, clock)
    expect(await first.current(primary, replacement.sub)).toEqual(active)
  })

  it('revokes before a delayed approval and keeps other active grants independent', async () => {
    const original = await connect()
    const differentClient = await connect(owner, secondary)
    const sameClient = await connect(other)
    const { nonce } = await request()
    await first.consumeIntent(nonce)
    expect(await second.disconnect(owner, original.grantId)).toBe(true)
    expect(await first.retryIntent(nonce)).toBeNull()
    expect(
      await first.approve({ nonce, ownerId: owner, sub: randomUUID(), scopes: both }),
    ).toBeNull()
    expect(await first.current(primary, original.sub)).toBeNull()
    expect(await first.current(secondary, differentClient.sub)).toMatchObject(differentClient)
    expect(await first.current(primary, sameClient.sub)).toMatchObject(sameClient)
  })

  it('rolls back activation and revocation if the client version cannot be updated', async () => {
    const original = await connect()
    const candidate = await pending()
    await a.db.run(sql`CREATE TRIGGER interrupt_version BEFORE UPDATE ON oauth_client_versions
      BEGIN SELECT RAISE(ABORT,'interrupted change'); END`)
    await expect(second.activate(primary, candidate.sub)).rejects.toThrow()
    await expect(first.disconnect(owner, original.grantId)).rejects.toThrow()
    expect(await second.current(primary, original.sub)).toMatchObject(original)
    expect(await second.current(primary, candidate.sub)).toBeNull()
    await b.db.run(sql`DROP TRIGGER interrupt_version`)
    expect(await first.activate(primary, candidate.sub)).toMatchObject({
      ...candidate,
      revision: 2,
    })
  })

  it('rejects removed owners and expired, consumed or stale intents before persisting a new approval', async () => {
    const { nonce } = await request()
    await first.consumeIntent(nonce)
    const input = { nonce, ownerId: other, sub: randomUUID(), scopes: read }
    await a.db.run(sql`DELETE FROM users WHERE id=${other}`)
    expect(await second.approve(input)).toBeNull()
    now += fiveMinutes
    expect(await second.approve({ ...input, ownerId: owner })).toBeNull()
    expect(await first.retryIntent(nonce)).toBeNull()
    const stale = await request()
    await connect()
    expect(await second.readIntent(stale.nonce)).toBeNull()
    expect(await second.consumeIntent(stale.nonce)).toBeNull()
    await second.expire()
    expect(
      await a.db.get(sql`SELECT count(*) n FROM oauth_intents WHERE expires_at<=${now}`),
    ).toEqual({ n: 0 })
  })

  it('binds a well-formed issuer code digest to one approval across activation', async () => {
    const authorizationCodeId = randomBytes(32).toString('base64url')
    const approve = async (sub: string, id: string) => {
      const { nonce } = await request()
      await first.consumeIntent(nonce)
      return second.approve({ nonce, ownerId: owner, sub, scopes: read, authorizationCodeId: id })
    }
    const sub = randomUUID()
    expect(await approve(sub, 'not-a-digest')).toBeNull()
    expect(await approve(sub, authorizationCodeId)).toBeTruthy()
    expect(await approve(randomUUID(), authorizationCodeId)).toBeNull()
    expect(await first.activate(primary, sub)).toMatchObject({ ownerId: owner, sub })
    expect(await approve(randomUUID(), authorizationCodeId)).toBeNull()
    const row = await b.db.get<{ sub: string }>(
      sql`SELECT sub FROM oauth_subjects WHERE authorization_code_id=${authorizationCodeId}`,
    )
    expect(row?.sub === sub).toBe(true)
  })

  it('allows just one of two simultaneous valid exchanges for the same subject', async () => {
    const candidate = await pending()
    const outcomes = await Promise.all([
      first.activate(primary, candidate.sub),
      second.activate(primary, candidate.sub),
    ])
    expect(outcomes.filter(Boolean)).toHaveLength(1)
    expect(await second.current(primary, candidate.sub)).toMatchObject({
      ...candidate,
      revision: 1,
    })
  })

  it('records 90 days, one calendar year, and a connection that never expires', async () => {
    const choose = async (lifetime: '90d' | '1y' | 'never', at = now) => {
      now = at
      const { nonce } = await request()
      await first.consumeIntent(nonce)
      const sub = randomUUID()
      expect(
        await second.approve({ nonce, ownerId: owner, sub, scopes: read, lifetime }),
      ).toBeTruthy()
      return first.activate(primary, sub)
    }
    const ninety = await choose('90d')
    expect(ninety?.expiresAt).toBe(now + 90 * 24 * 60 * 60 * 1000)
    const leap = Date.UTC(2024, 1, 29, 12, 34, 56, 789)
    const year = await choose('1y', leap)
    expect(year?.expiresAt).toBe(apiKeyExpiresAt('1y', new Date(leap))?.getTime())
    const forever = await choose('never', leap)
    expect(forever?.expiresAt).toBeNull()
    now = Date.UTC(2036, 0, 1)
    expect(await second.current(primary, forever?.sub ?? '')).toEqual(forever)
    await first.expire()
    expect(await second.list(owner)).toEqual([
      expect.objectContaining({ grantId: forever?.grantId, expiresAt: null }),
    ])
  })

  it.each(
    [
      [],
      ['meals:append'],
      ['offline_access'],
      ['meals:read', 'meals:read'],
      ['meals:read', 'food-entries:write'],
    ].map((scopes) => ({ scopes })),
  )('declines invalid scopes $scopes', async ({ scopes }) => {
    const { nonce } = await request()
    await first.consumeIntent(nonce)
    expect(await second.approve({ nonce, ownerId: owner, sub: randomUUID(), scopes })).toBeNull()
  })
})
