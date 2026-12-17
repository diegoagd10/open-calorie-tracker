import { createHash, randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sql } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
import { clientProfile } from '../src/auth/oauth/clients.js'
import { ensureGrokBot } from '../src/auth/oauth/issuer.js'
import { grantFixture, issued } from './oauth-grant.js'

const opaque = () => randomBytes(32).toString('base64url')
const grok = clientProfile('grok-bot')
if (!grok) throw new Error('Grok Bot client is not registered')

describe('pre-registered Grok Bot public client', () => {
  let dir: string
  let fixture: Awaited<ReturnType<typeof grantFixture>>
  let service: Awaited<ReturnType<typeof fixture.open>>

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'oct-grok-'))
    fixture = await grantFixture('file:' + join(dir, 'test.db'))
    service = await fixture.open()
  })
  afterEach(async () => {
    await service.app.close()
    await rm(dir, { recursive: true, force: true })
  })

  it('accepts the stored public client on authorize and token with none and PKCE', async () => {
    const oauth = fixture.config.oauth
    if (!oauth) throw new Error('Expected OAuth')
    const resource = oauth.origin + '/mcp'
    await ensureGrokBot(service.issuer, resource)
    const [stored] = await service.database.db.all<{
      method: string
      redirects: string
      discovery: string | null
      links: number
    }>(sql`
      SELECT c.tokenEndpointAuthMethod AS method, c.redirectUris AS redirects,
             c.clientDiscoveryId AS discovery,
             (SELECT count(*) FROM issuer_oauth_client_resource WHERE clientId=c.clientId) AS links
      FROM issuer_oauth_client c WHERE c.clientId=${grok.id}`)
    expect(stored).toMatchObject({ method: 'none', discovery: null, links: 1 })
    expect(JSON.parse(stored?.redirects ?? '[]')).toEqual([grok.redirectUri])
    const verifier = opaque()
    const query = new URLSearchParams({
      client_id: grok.id,
      redirect_uri: grok.redirectUri,
      response_type: 'code',
      state: opaque(),
      resource,
      scope: 'meals:read offline_access',
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    })
    const authorize = await service.issuer.handler(
      new Request(oauth.origin + '/api/auth/oauth2/authorize?' + query.toString(), {
        headers: { accept: 'application/json' },
      }),
    )
    expect(authorize.status).toBe(200)
    const body = (await authorize.json()) as { url?: string }
    expect(new URL(body.url ?? '', oauth.origin).pathname).toBe('/connect')
    const wrong = new URLSearchParams(query)
    wrong.set('redirect_uri', grok.redirectUri + '/')
    const rejected = await service.issuer.handler(
      new Request(oauth.origin + '/api/auth/oauth2/authorize?' + wrong.toString()),
    )
    expect(rejected.status).toBe(400)
    const code = await service.approve({ client_id: grok.id, redirect_uris: [grok.redirectUri] }, [
      'meals:read',
      'offline_access',
    ])
    expect(code.has('client_secret')).toBe(false)
    const pair = await issued(await service.exchange(code))
    expect(pair.token_type.toLowerCase()).toBe('bearer')
    expect(await service.access.resolve(pair.access_token)).toMatchObject({
      kind: 'oauth',
      clientId: grok.id,
    })
  })
})
