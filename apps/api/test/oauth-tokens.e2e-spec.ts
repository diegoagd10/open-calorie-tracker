import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ServiceUnavailableException } from '@nestjs/common'
import { sql } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { OAuthAccess } from '../src/auth/oauth/access.js'
import { OAuthTokens } from '../src/auth/oauth/tokens.js'
import { ConnectionStore } from '../src/auth/oauth/connections/store.js'
import { userIdSchema } from '../src/auth/policy/actors.js'
import { AppConfig } from '../src/config/config.js'
import { TEST_ENV } from './app.js'
import { createConvertedApp } from './converted-web.js'
import { claude, chatgpt } from './oauth-clients.js'
import { grantFixture, issued } from './oauth-grant.js'

const opaque = () => randomBytes(32).toString('base64url')
const rejected = async (response: Response, error = 'invalid_grant', status = 400) => {
  expect(response.status).toBe(status)
  expect(response.headers.get('cache-control')).toContain('no-store')
  expect(response.headers.has('set-cookie')).toBe(false)
  const body = (await response.json()) as Record<string, unknown>
  expect(Object.keys(body)).toEqual(['error'])
  expect(body['error']).toBe(error)
}
const empty = {
  subjects: 0,
  sessions: 0,
  codes: 0,
  access: 0,
  refresh: 0,
  consent: 0,
  pending: 0,
  active: 0,
}

describe('private OAuth grant service', () => {
  let dir: string
  let fixture: Awaited<ReturnType<typeof grantFixture>>
  let service: Awaited<ReturnType<typeof fixture.open>>
  const reopen = async () => {
    await service.app.close()
    service = await fixture.open()
  }
  const open = async (
    client: typeof claude | typeof chatgpt = claude,
    scopes = ['meals:read', 'offline_access'],
  ) => {
    const code = await service.approve(client, scopes)
    const response = await service.exchange(code)
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(response.headers.get('pragma')).toBe('no-cache')
    const pair = await issued(response)
    const actor = await service.access.resolve(pair.access_token)
    if (!actor) throw new Error('Expected delegated actor')
    return { actor, code, pair }
  }

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'oct-oauth-'))
    fixture = await grantFixture('file:' + join(dir, 'test.db'))
    service = await fixture.open()
  })
  afterEach(async () => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    await service.app.close()
    await rm(dir, { recursive: true, force: true })
  })

  it.each([claude, chatgpt])(
    'verifies $client_name S256 access through restart and closes a reused refresh family',
    async (client) => {
      const { actor, pair } = await open(client, ['meals:read', 'meals:append', 'offline_access'])
      expect(actor.grantId).toMatch(/^[a-f0-9-]{36}$/)
      expect(actor).toEqual({
        kind: 'oauth',
        clientId: client.client_id,
        userId: service.owner.userId,
        grantId: actor.grantId,
        permissions: ['meals:read', 'meals:append'],
      })
      expect(pair.expires_in).toBeGreaterThan(0)
      expect(pair.expires_in).toBeLessThanOrEqual(600)
      expect(pair.token_type.toLowerCase()).toBe('bearer')
      expect(await service.counts()).toMatchObject({
        sessions: 0,
        active: 1,
        pending: 0,
        subjects: 1,
      })
      if (!pair.refresh_token) throw new Error('Expected consented offline access')
      expect(await service.access.resolve(pair.refresh_token)).toBeNull()
      await reopen()
      expect(await service.access.resolve(pair.access_token)).toEqual(actor)
      const next = await issued(
        await service.renew(client, pair.refresh_token, 'meals:read offline_access'),
      )
      expect(next.refresh_token !== pair.refresh_token).toBe(true)
      expect(await service.access.resolve(next.access_token)).toEqual({
        ...actor,
        permissions: ['meals:read'],
      })
      if (!next.refresh_token) throw new Error('Expected rotation')
      await rejected(
        await service.renew(client, next.refresh_token, 'meals:read meals:append offline_access'),
        'invalid_scope',
      )
      await service.endGrace()
      await rejected(await service.renew(client, pair.refresh_token))
      expect(await service.access.resolve(next.access_token)).toBeNull()
      await rejected(await service.renew(client, next.refresh_token))
      expect(await service.counts()).toEqual(empty)
    },
  )

  it.each([claude, chatgpt])(
    'preserves the $client_name grant across a failed or abandoned exchange and refuses code replay',
    async (client) => {
      const { actor, pair } = await open(client, ['meals:read'])
      expect(pair.refresh_token === undefined).toBe(true)
      const abandoned = await service.approve(client)
      await service.database.db.run(sql`UPDATE oauth_pending SET expires_at=0`)
      await rejected(await service.exchange(abandoned))
      expect(await service.access.resolve(pair.access_token)).toEqual(actor)
      const code = await service.approve(client)
      const crossed = new URLSearchParams(code)
      crossed.set('resource', 'https://other.invalid/mcp')
      await rejected(await service.exchange(crossed), 'invalid_target')
      const wrong = new URLSearchParams(code)
      wrong.set('code_verifier', opaque())
      await rejected(await service.exchange(wrong))
      expect(await service.access.resolve(pair.access_token)).toEqual(actor)
      const next = await issued(await service.exchange(code))
      expect(await service.access.resolve(pair.access_token)).toBeNull()
      expect((await service.access.resolve(next.access_token))?.grantId !== actor.grantId).toBe(
        true,
      )
      await rejected(await service.exchange(code))
      expect(await service.access.resolve(next.access_token)).toBeNull()
      expect(await service.counts()).toEqual(empty)
    },
  )

  it.each([claude, chatgpt])(
    'revokes only the authenticated client and treats an unknown $client_name token idempotently',
    async (client) => {
      const other = client === claude ? chatgpt : claude
      const one = await open(client)
      const two = await open(other)
      expect((await service.revoke(client, opaque())).status).toBe(200)
      await service.revoke(other, one.pair.access_token)
      expect(await service.access.resolve(one.pair.access_token)).toEqual(one.actor)
      for (let i = 0; i < 2; i++)
        expect((await service.revoke(client, one.pair.access_token)).status).toBe(200)
      expect(await service.access.resolve(one.pair.access_token)).toBeNull()
      expect(await service.access.resolve(two.pair.access_token)).toEqual(two.actor)
      if (!two.pair.refresh_token) throw new Error('Expected refresh token')
      expect((await service.revoke(other, two.pair.refresh_token)).status).toBe(200)
      expect(await service.counts()).toEqual(empty)
    },
  )

  it('rejects repeated assertions even when revoking an unknown token', async () => {
    const signed = await fixture.sign(
      new URLSearchParams({ client_id: chatgpt.client_id, token: opaque() }),
      'revoke',
    )
    expect((await service.tokens.revoke(signed)).status).toBe(200)
    await rejected(await service.tokens.revoke(signed), 'invalid_client')
  })

  it('refuses duplicate and extra grant fields before calling the SDK', async () => {
    const code = await service.approve()
    const duplicate = new URLSearchParams(code)
    duplicate.append('resource', code.get('resource') ?? '')
    await rejected(await service.exchange(duplicate), 'invalid_request')
    const added = new URLSearchParams(code)
    added.set('client_secret', opaque())
    await rejected(await service.exchange(added), 'invalid_request')
    const unknown = new URLSearchParams({ client_id: claude.client_id, grant_type: 'password' })
    await rejected(await service.exchange(unknown), 'unsupported_grant_type')
    await rejected(await service.tokens.exchange(await service.approve(chatgpt)), 'invalid_client')
  })

  it('bypasses no check on reader failure, expired connection or forged permissions', async () => {
    const { actor, pair } = await open()
    const lookup = vi.spyOn(service.reader, 'introspect')
    lookup.mockRejectedValueOnce(new ServiceUnavailableException())
    await expect(service.access.resolve(pair.access_token)).rejects.toMatchObject({ status: 503 })
    const claims = await lookup(pair.access_token)
    if (!claims.active) throw new Error('Expected live access')
    for (const change of [
      { exp: 0 },
      { iss: 'https://other.invalid' },
      { aud: 'https://other.invalid/mcp' },
      { scope: 'meals:read food-entries:write' },
      { client_id: chatgpt.client_id },
      { sub: opaque() },
    ]) {
      lookup.mockResolvedValueOnce({ ...claims, ...change })
      expect(await service.access.resolve(pair.access_token)).toBeNull()
    }
    lookup.mockResolvedValueOnce({ ...claims, scope: 'meals:read meals:append' })
    expect(await service.access.resolve(pair.access_token)).toEqual(actor)
    expect(await service.access.resolve(pair.access_token)).toEqual(actor)
    await service.database.db.run(sql`UPDATE oauth_connections SET expires_at=0`)
    expect(await service.access.resolve(pair.access_token)).toBeNull()
    if (!pair.refresh_token) throw new Error('Expected offline access')
    await rejected(await service.renew(claude, pair.refresh_token))
    expect(await service.counts()).toEqual(empty)
  })

  it('replays a refresh inside the grace window and closes the grant after it', async () => {
    const { actor, pair } = await open()
    const { refresh_token: token } = pair
    if (!token) throw new Error('Expected offline access')
    const first = await issued(await service.renew(claude, token))
    const replayed = await issued(await service.renew(claude, token))
    expect(replayed.access_token).toBe(first.access_token)
    expect(await service.access.resolve(first.access_token)).toEqual(actor)
    await rejected(await service.renew(claude, token, 'meals:read'))
    expect(await service.access.resolve(first.access_token)).toEqual(actor)
    const outcomes = await Promise.all([service.renew(claude, token), service.renew(claude, token)])
    expect(outcomes.map((response) => response.status)).toEqual([200, 200])
    expect(await service.access.resolve(first.access_token)).toEqual(actor)
    await service.endGrace()
    await rejected(await service.renew(claude, token))
    expect(await service.access.resolve(first.access_token)).toBeNull()
    expect(await service.counts()).toEqual(empty)
    await reopen()
    const next = await open()
    await rejected(await service.renew(claude, token))
    expect(await service.access.resolve(next.pair.access_token)).toEqual(next.actor)
  })

  const rotate = async () => {
    const { actor, pair } = await open()
    const token = pair.refresh_token
    if (!token) throw new Error('Expected offline access')
    const next = await issued(await service.renew(claude, token))
    return { actor, token, next }
  }

  it('allows a refresh retry for 30 full seconds without extending the deadline', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const start = Math.ceil(Date.now() / 1000) * 1000 + 850
    vi.setSystemTime(start)
    const { actor, token, next } = await rotate()
    await reopen()
    vi.setSystemTime(start + 29_999)
    const retry = await service.renew(claude, token)
    expect(retry.status).toBe(200)
    expect((await issued(retry)).access_token === next.access_token).toBe(true)
    expect(await service.access.resolve(next.access_token)).toEqual(actor)
    vi.setSystemTime(start + 30_000)
    await rejected(await service.renew(claude, token))
    expect(await service.access.resolve(next.access_token)).toBeNull()
  })

  it('keeps a refresh retry valid after a temporary reader failure', async () => {
    const { actor, token, next } = await rotate()
    vi.spyOn(service.reader, 'introspect').mockRejectedValueOnce(new ServiceUnavailableException())
    await rejected(await service.renew(claude, token), 'temporarily_unavailable', 503)
    const retry = await service.renew(claude, token)
    expect(retry.status).toBe(200)
    expect((await issued(retry)).access_token === next.access_token).toBe(true)
    expect(await service.access.resolve(next.access_token)).toEqual(actor)
  })

  it('closes a spent refresh grant on invalid scope only after grace', async () => {
    const { actor, token, next } = await rotate()
    const mismatch = () => service.renew(claude, token, 'meals:append')
    await rejected(await mismatch(), 'invalid_scope')
    expect(await service.access.resolve(next.access_token)).toEqual(actor)
    await service.endGrace()
    await rejected(await mismatch(), 'invalid_scope')
    expect(await service.access.resolve(next.access_token)).toBeNull()
  })

  it.each(['request', 'response'])(
    'matches the issuer when a refresh mismatch %s crosses the deadline',
    async (delayed) => {
      vi.useFakeTimers({ toFake: ['Date'] })
      const start = Math.ceil(Date.now() / 1000) * 1000
      vi.setSystemTime(start)
      const { actor, token, next } = await rotate()
      vi.setSystemTime(start + 29_950)
      const handle = service.issuer.handler.bind(service.issuer)
      vi.spyOn(service.issuer, 'handler').mockImplementationOnce(async (request) => {
        if (delayed === 'request') vi.setSystemTime(start + 30_050)
        const response = await handle(request)
        if (delayed === 'response') vi.setSystemTime(start + 30_050)
        return response
      })
      await rejected(await service.renew(claude, token, 'meals:read'))
      const active = delayed === 'response'
      expect(await service.access.resolve(next.access_token)).toEqual(active ? actor : null)
      expect((await service.access.list(service.owner)).connections).toHaveLength(active ? 1 : 0)
    },
  )

  it('keeps a dated refresh token when the connection never expires', async () => {
    const pair = await issued(
      await service.exchange(
        await service.approve(claude, ['meals:read', 'offline_access'], 'never'),
      ),
    )
    const grant = await service.database.db.get<{ expiresAt: number | null }>(
      sql`SELECT expires_at AS expiresAt FROM oauth_connections WHERE revoked_at IS NULL`,
    )
    const refresh = await service.database.db.get<{ expiresAt: number | null }>(
      sql`SELECT expiresAt FROM issuer_oauth_refresh_token`,
    )
    expect(grant?.expiresAt).toBeNull()
    expect(refresh?.expiresAt).toBeGreaterThan(Date.now())
    expect(await service.access.resolve(pair.access_token)).toMatchObject({
      kind: 'oauth',
      userId: service.owner.userId,
    })
  })

  it('discards an exchange response that became stale during final introspection', async () => {
    const code = await service.approve()
    const reader = service.reader
    const inspect = reader.introspect.bind(reader)
    const store = new ConnectionStore(service.database)
    let called = 0
    vi.spyOn(reader, 'introspect').mockImplementation(async (token) => {
      const result = await inspect(token)
      if (result.active && ++called === 2) {
        const current = await store.current(result.client_id, result.sub)
        if (!current) throw new Error('Missing newly activated grant')
        await service.access.disconnect(service.owner, current.grantId)
      }
      return result
    })
    await rejected(await service.exchange(code))
    expect(called).toBe(2)
    expect(await service.counts()).toEqual(empty)
  })

  it('revokes first and retries interrupted cleanup without leaking the database error', async () => {
    const { actor, pair } = await open()
    await service.database.db.run(
      sql`CREATE TRIGGER interrupt_cleanup BEFORE DELETE ON issuer_user BEGIN SELECT RAISE(ABORT,'private database failure'); END`,
    )
    await expect(service.access.disconnect(service.owner, actor.grantId)).rejects.toMatchObject({
      status: 503,
    })
    expect(await service.access.resolve(pair.access_token)).toBeNull()
    expect(await service.counts()).toMatchObject({ subjects: 1, active: 0 })
    await service.database.db.run(sql`DROP TRIGGER interrupt_cleanup`)
    await reopen()
    expect(await service.counts()).toEqual(empty)
    await service.access.disconnect(service.owner, actor.grantId)
    expect(await service.access.resolve(pair.access_token)).toBeNull()
  })

  it('rejects an unbound SDK result and keeps the prior grant when the reader is down', async () => {
    const original = await open()
    const lookup = vi.spyOn(service.reader, 'introspect')
    lookup.mockRejectedValueOnce(new ServiceUnavailableException())
    await rejected(await service.exchange(await service.approve()), 'temporarily_unavailable', 503)
    expect(await service.access.resolve(original.pair.access_token)).toEqual(original.actor)
    const claims = await lookup(original.pair.access_token)
    if (!claims.active) throw new Error('Expected live access')
    lookup.mockResolvedValueOnce(claims)
    await rejected(await service.exchange(await service.approve()))
    expect(await service.access.resolve(original.pair.access_token)).toEqual(original.actor)
  })

  it('declines malformed fields, unsupported clients and invalid client authentication', async () => {
    const code = await service.approve()
    for (const [field, value, error] of [
      ['code', '', 'invalid_request'],
      ['client_id', 'https://other.invalid', 'invalid_client'],
      ['redirect_uri', claude.redirect_uris[0] + '/', 'invalid_client'],
      ['code_verifier', 'short', 'invalid_request'],
    ] as const) {
      const params = new URLSearchParams(code)
      params.set(field, value)
      await rejected(await service.exchange(params), error)
    }
    const revoke = new URLSearchParams({ client_id: claude.client_id, token: opaque() })
    revoke.append('token', opaque())
    await rejected(await service.tokens.revoke(revoke), 'invalid_request')
    const missing = new URLSearchParams({ client_id: chatgpt.client_id, token: opaque() })
    await rejected(await service.tokens.revoke(missing), 'invalid_client')
    const pair = await issued(await service.exchange(code))
    if (!pair.refresh_token) throw new Error('Expected offline access')
    const renewal = new URLSearchParams({
      client_id: claude.client_id,
      grant_type: 'refresh_token',
      refresh_token: pair.refresh_token,
      resource: 'https://other.invalid',
    })
    await rejected(await service.exchange(renewal), 'invalid_target')
    renewal.delete('resource')
    const renewed = await issued(await service.exchange(renewal))
    expect((await service.access.resolve(renewed.access_token))?.userId).toBe(service.owner.userId)
  })

  it('keeps authorization disabled offline and permits owner-only disconnect with cleanup', async () => {
    const { actor } = await open()
    await service.app.close()
    const app = await createConvertedApp(
      AppConfig.fromEnv({ ...TEST_ENV, DATABASE_URL: fixture.config.databaseUrl }),
    )
    try {
      const access = app.get(OAuthAccess)
      const tokens = app.get(OAuthTokens)
      expect(await access.resolve(opaque())).toBeNull()
      expect((await tokens.exchange(new URLSearchParams())).status).toBe(404)
      expect((await tokens.revoke(new URLSearchParams())).status).toBe(404)
      await access.disconnect({ kind: 'web', userId: userIdSchema.parse(2) }, actor.grantId)
      await access.disconnect(service.owner, actor.grantId)
      await access.disconnect(service.owner, actor.grantId)
    } finally {
      await app.close()
    }
    service = await fixture.open()
    expect(await service.counts()).toEqual(empty)
  })
})
