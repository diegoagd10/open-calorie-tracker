import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vite-plus/test'
import { OAuthAccess } from '../src/auth/oauth/access.js'
import { oauthHttpFixture } from './oauth-client-flow.js'
import { claude, chatgpt } from './oauth-clients.js'

it.each([claude, chatgpt])(
  'connects, refreshes and revokes $client_name through only the public routes',
  async (client) => {
    const dir = await mkdtemp(join(tmpdir(), 'oct-client-'))
    onTestFinished(() => rm(dir, { recursive: true, force: true }))
    const fixture = await oauthHttpFixture('file:' + join(dir, 'private.db'))
    const server = await fixture.openHttp()
    onTestFinished(() => server.app.close())
    const access = server.app.get(OAuthAccess)
    const first = await server.connect(client)
    expect(first.scope.split(' ').includes('meals:append')).toBe(false)
    expect(Boolean(await access.resolve(first.access_token))).toBe(true)
    if (!first.refresh_token) throw new Error('Expected refresh token')
    const renewed = await server.renew(client, first.refresh_token)
    expect(renewed.access_token !== first.access_token).toBe(true)
    expect(Boolean(await access.resolve(renewed.access_token))).toBe(true)
    for (let i = 0; i < 2; i++) {
      const response = await server.revoke(client, renewed.access_token)
      expect(response.status).toBe(200)
      expect(response.headers['cache-control']).toBe('no-store')
      expect(response.headers['set-cookie']).toBeUndefined()
    }
    expect(Boolean(await access.resolve(renewed.access_token))).toBe(false)
  },
)

it('uses the configured read-only mode throughout a full authorization and exchange', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'oct-read-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  const fixture = await oauthHttpFixture('file:' + join(dir, 'read.db'), 'read')
  const server = await fixture.openHttp()
  onTestFinished(() => server.app.close())
  const pair = await server.connect(claude, fixture.credentials, ['meals:read'])
  expect(pair.scope).toBe('meals:read')
  expect(pair.refresh_token === undefined).toBe(true)
})

it.each([claude, chatgpt])(
  'keeps only approved granular operations when $client_name connects and refreshes',
  async (client) => {
    const dir = await mkdtemp(join(tmpdir(), 'oct-client-'))
    onTestFinished(() => rm(dir, { recursive: true, force: true }))
    const fixture = await oauthHttpFixture('file:' + join(dir, 'private.db'), 'granular')
    const server = await fixture.openHttp()
    onTestFinished(() => server.app.close())
    const access = server.app.get(OAuthAccess)
    const selected = ['mcp:log_water', 'offline_access']
    const requested = ['mcp:get_weight_history', ...selected]
    const first = await server.connect(client, fixture.credentials, selected, requested)
    expect(first.scope).toBe(selected.join(' '))
    expect(await access.list(fixture.owner)).toMatchObject({
      connections: [{ tools: ['log_water'], offline: true }],
    })
    if (!first.refresh_token) throw new Error('Expected refresh token')
    const renewed = await server.renew(client, first.refresh_token)
    expect((await access.resolve(renewed.access_token))?.permissions).toEqual(['mcp:log_water'])
    expect((await server.revoke(client, renewed.access_token)).status).toBe(200)
    expect(await access.resolve(renewed.access_token)).toBeNull()

    const narrowed = await server.connect(
      client,
      fixture.credentials,
      ['mcp:get_weight_history'],
      requested,
    )
    expect(narrowed.scope).toBe('mcp:get_weight_history')
    expect(narrowed.refresh_token).toBeUndefined()
  },
)
