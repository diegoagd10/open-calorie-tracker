import { randomBytes, createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { AuthService } from '../src/auth/auth.service.js'
import { authorizeRequest } from '../src/auth/oauth/consent/request.js'
import { approveSubject, signQuery, consentIssuer } from '../src/auth/oauth/consent/action.js'
import { OAuthConsent } from '../src/auth/oauth/consent/consent.js'
import { ConnectionStore } from '../src/auth/oauth/connections/store.js'
import { WebProvider } from '../src/auth/web/web-provider.js'
import { Database } from '../src/db/database.js'
import { createTestApp, type TestApp } from './app.js'
import { claude, chatgpt, clientFixtures } from './oauth-clients.js'

const random = () => randomBytes(32).toString('base64url')
const origin = 'https://oct.invalid'
const ip = '127.0.0.1'
const credential = { username: 'Reader', password: random() }
const reduced = { accept: true, scopes: ['meals:read'], lifetime: '30d', ...credential } as const
const authorize = (client: typeof claude | typeof chatgpt = claude) => {
  const verifier = random()
  return new URLSearchParams({
    client_id: client.client_id,
    redirect_uri: client.redirect_uris[0],
    state: random(),
    resource: origin + '/mcp',
    response_type: 'code',
    scope: 'meals:read meals:append offline_access',
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  })
}

describe('private approval bridge', () => {
  let app: TestApp
  let service: OAuthConsent
  let store: ConnectionStore
  let auth: AuthService
  let database: Database
  let owner: number
  const config = { mode: 'append' as const, origin, issuerSecret: random(), tokenHashKey: random() }
  const begin = async (query = authorize()) => {
    const result = await service.begin(query)
    if (!('nonce' in result)) throw new Error('expected interactive flow')
    return result.nonce
  }
  const sessionCounts = async () =>
    database.db.get(sql`SELECT
    (SELECT count(*) FROM ba_session) AS web,
    (SELECT count(*) FROM issuer_user) AS subjects,
    (SELECT count(*) FROM issuer_session) AS technical,
    (SELECT count(*) FROM oauth_pending) AS pending,
    (SELECT count(*) FROM oauth_connections) AS active`)
  const empty = { web: 0, subjects: 0, technical: 0, pending: 0, active: 0 }

  beforeEach(async () => {
    app = await createTestApp()
    database = app.get(Database)
    store = new ConnectionStore(database)
    auth = app.get(AuthService)
    const web = app.get(WebProvider)
    const session = await web.signUp({ ...credential, confirmPassword: credential.password })
    owner = session.actor.userId
    await web.end(session)
    service = new OAuthConsent(database, config, auth, clientFixtures().fetch)
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    await app.close()
  })

  it.each([claude, chatgpt])(
    'binds a reduced approval to the verified owner for $client_name',
    async (client) => {
      const query = authorize(client)
      const nonce = await begin(query)
      const view = await service.inspect(nonce)
      expect(view.client.id).toBe(client.client_id)
      expect(view.scopes).toEqual(['meals:read', 'meals:append', 'offline_access'])
      expect(view).not.toHaveProperty('query')
      const decision = {
        ...reduced,
        ownerId: owner + 100,
        redirect_uri: 'https://elsewhere.invalid',
      }
      const result = await service.decide(nonce, decision, ip)
      if (!('redirect' in result)) throw new Error('expected accepted callback')
      const destination = new URL(result.redirect)
      expect(destination.origin + destination.pathname).toBe(client.redirect_uris[0])
      expect([...destination.searchParams.keys()].sort()).toEqual(['code', 'iss', 'state'])
      expect(destination.searchParams.get('state')).toBe(query.get('state'))
      expect(destination.searchParams.get('iss')).toBe(origin + '/api/auth')
      expect(destination.searchParams.get('code')).toBeTruthy()
      expect(await sessionCounts()).toEqual({ ...empty, technical: 1, subjects: 1, pending: 1 })
      expect(await database.db.all(sql`SELECT owner_id FROM oauth_pending`)).toEqual([
        { owner_id: owner },
      ])
      expect(
        await database.db.all(
          sql`SELECT userId FROM issuer_session WHERE userId IN (SELECT sub FROM oauth_pending)`,
        ),
      ).toHaveLength(1)
      await expect(service.decide(nonce, reduced, ip)).rejects.toMatchObject({ status: 400 })
    },
  )

  it('gives the technical subject action no HTTP path', async () => {
    const issuer = consentIssuer(database, config, clientFixtures().fetch)
    for (const path of ['open-subject', 'openSubject', 'resume']) {
      const res = await issuer.handler(
        new Request(origin + '/api/auth/' + path, {
          method: 'POST',
          headers: { origin, 'content-type': 'application/json' },
          body: JSON.stringify({ oauth_query: 'opaque' }),
        }),
      )
      expect(res.status).toBe(404)
      expect(res.headers.has('set-cookie')).toBe(false)
    }
    expect(await sessionCounts()).toEqual(empty)
  })

  it('cancels without a password, code or technical subject', async () => {
    const query = authorize()
    const nonce = await begin(query)
    const confirm = vi.spyOn(auth, 'confirmOwner')
    const result = await service.decide(nonce, { accept: false }, ip)
    if (!('redirect' in result)) throw new Error('expected cancellation callback')
    const url = new URL(result.redirect)
    expect(url.origin + url.pathname).toBe(claude.redirect_uris[0])
    expect(Object.fromEntries(url.searchParams)).toEqual({
      iss: origin + '/api/auth',
      error: 'access_denied',
      state: query.get('state'),
    })
    expect(confirm).not.toHaveBeenCalled()
    expect(await sessionCounts()).toEqual(empty)
    await expect(service.inspect(nonce)).rejects.toMatchObject({ status: 400 })
  })

  it('returns login_required for a silent authorization without making an intent', async () => {
    const query = authorize()
    query.set('prompt', 'none')
    const result = await service.begin(query)
    if (!('redirect' in result)) throw new Error('expected silent error')
    expect(Object.fromEntries(new URL(result.redirect).searchParams)).toEqual({
      iss: origin + '/api/auth',
      error: 'login_required',
      state: query.get('state'),
    })
    expect(await database.db.all(sql`SELECT 1 FROM oauth_intents`)).toEqual([])
  })

  it.each([
    ['client_id', 'https://example.invalid/client'],
    ['redirect_uri', chatgpt.redirect_uris[0]],
    ['resource', origin + '/mcp/'],
    ['scope', 'meals:read water:write'],
    ['scope', 'meals:append'],
    ['scope', 'meals:read meals:read'],
    ['state', ''],
    ['response_type', 'token'],
    ['code_challenge_method', 'plain'],
    ['code_challenge', 'short'],
    ['response_mode', 'fragment'],
  ])('rejects invalid %s before redirection', async (key, value) => {
    const query = authorize()
    query.set(key, value)
    await expect(service.begin(query)).rejects.toMatchObject({ status: 400 })
  })

  it('rejects duplicated parameters, unauthorized scope expansion and forged consent data', async () => {
    const query = authorize()
    query.append('state', random())
    await expect(service.begin(query)).rejects.toMatchObject({ status: 400 })
    const nonce = await begin()
    await expect(
      service.decide(nonce, { ...reduced, scopes: ['meals:read', 'unknown'] }, ip),
    ).rejects.toMatchObject({ status: 400 })
    const modified = await begin()
    await database.db.run(sql`UPDATE oauth_intents SET signed_query=signed_query || '&scope=other'`)
    await expect(service.inspect(modified)).rejects.toMatchObject({ status: 400 })
    await expect(service.decide(modified, reduced, ip)).rejects.toMatchObject({ status: 400 })
    expect(await sessionCounts()).toEqual(empty)
  })

  it('uses the original deadline after a failed password and rejects a displaced intent', async () => {
    const first = await begin()
    const initial = await store.readIntent(first)
    const result = await service.decide(first, { ...reduced, password: random() }, ip)
    if (!('retry' in result)) throw new Error('expected retry')
    expect(result.status).toBe(401)
    expect(result.retry).not.toBe(first)
    expect((await store.readIntent(result.retry))?.expiresAt).toBe(initial?.expiresAt)
    expect(await store.readIntent(first)).toBeNull()
    expect(await sessionCounts()).toEqual(empty)
    await expect(service.decide(result.retry, reduced, ip)).resolves.toHaveProperty('redirect')
  })

  it('removes only the rejected subject and its code when the callback cannot be delivered', async () => {
    const query = authorize()
    await service.decide(await begin(), reduced, ip)
    const before = await database.db.all(sql`SELECT identifier FROM issuer_verification`)
    expect(before).toHaveLength(1)
    const issuer = consentIssuer(database, config, clientFixtures().fetch)
    const request = authorizeRequest(config, query)
    const signed = await signQuery(issuer, config, query, request)
    await expect(
      approveSubject(database, issuer, config, signed, request, reduced.scopes, async () => {
        throw new Error('callback rejected')
      }),
    ).rejects.toThrow('callback rejected')
    expect(await database.db.all(sql`SELECT identifier FROM issuer_verification`)).toEqual(before)
    expect(await sessionCounts()).toEqual({ ...empty, technical: 1, subjects: 1, pending: 1 })
  })

  it('cleans the technical session if revision tracking rejects persistence', async () => {
    vi.spyOn(ConnectionStore.prototype, 'approve').mockResolvedValueOnce(null)
    await expect(service.decide(await begin(), reduced, ip)).rejects.toMatchObject({ status: 400 })
    expect(await sessionCounts()).toEqual(empty)
    expect(await database.db.all(sql`SELECT 1 FROM issuer_verification`)).toEqual([])
  })

  it('does not grant append when the environment only allows reading', async () => {
    service = new OAuthConsent(database, { ...config, mode: 'read' }, auth, clientFixtures().fetch)
    await expect(service.begin(authorize())).rejects.toMatchObject({ status: 400 })
  })
})
