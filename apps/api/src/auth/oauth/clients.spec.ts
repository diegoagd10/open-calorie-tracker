import type { ClientMetadataResourceFetch } from '@better-auth/oauth-provider'
import { SignJWT } from 'jose'
import { createHash, randomBytes } from 'node:crypto'
import { beforeEach, describe, expect, it, onTestFinished } from 'vite-plus/test'
import { chatgpt, claude, clientFixtures, cursor } from '../../../test/oauth-clients.js'
import type { IssuerConfig } from '../../config/oauth.js'
import { Database } from '../../db/database.js'
import { createIssuer } from './issuer.js'

const key = () => randomBytes(32).toString('hex')
const config: IssuerConfig = {
  mode: 'append',
  origin: 'https://oct.invalid',
  issuerSecret: key(),
  tokenHashKey: key(),
}
const issuer = config.origin + '/api/auth'
const endpoint = issuer + '/oauth2/token'
const resource = config.origin + '/mcp'
const challenge = createHash('sha256').update(key()).digest('base64url')
let database: Database
let fixture: ReturnType<typeof clientFixtures>

beforeEach(async () => {
  database = await Database.connect(':memory:', key())
  onTestFinished(() => database.close())
  fixture = clientFixtures()
})

const start = (fetch: ClientMetadataResourceFetch = fixture.fetch) => {
  const auth = createIssuer(database, config, [], fetch)
  const send = (url: string, body?: URLSearchParams) =>
    auth.handler(
      new Request(url, {
        headers: { accept: 'application/json' },
        ...(body ? { method: 'POST', body } : {}),
      }),
    )
  const authorize = (
    client: { client_id: string; redirect_uris: readonly string[] },
    redirect?: string,
    id: string = client.client_id,
  ) => {
    const callback = redirect ?? client.redirect_uris[0]
    if (!callback) throw new Error('Missing callback')
    const query = new URLSearchParams({
      client_id: id,
      redirect_uri: callback,
      state: key(),
      resource,
      scope: 'meals:read offline_access',
      response_type: 'code',
      prompt: 'consent',
      code_challenge_method: 'S256',
      code_challenge: challenge,
    })
    return send(issuer + '/oauth2/authorize?' + query.toString())
  }
  const refresh = async (assertion?: string) => {
    const request = new URLSearchParams({
      client_id: chatgpt.client_id,
      grant_type: 'refresh_token',
      refresh_token: key(),
      resource,
    })
    if (assertion) {
      request.set('client_assertion_type', 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer')
      request.set('client_assertion', assertion)
    }
    const response = await send(endpoint, request)
    return ((await response.json()) as { error?: string }).error
  }
  const exchange = async (redirect: string) => {
    const body = new URLSearchParams({
      client_id: claude.client_id,
      grant_type: 'authorization_code',
      code: key(),
      code_verifier: key(),
      resource,
      redirect_uri: redirect,
    })
    const response = await send(endpoint, body)
    return ((await response.json()) as { error?: string }).error
  }
  const revoke = async (assertion: string) => {
    const response = await send(
      issuer + '/oauth2/revoke',
      new URLSearchParams({
        client_id: chatgpt.client_id,
        token: key(),
        client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
        client_assertion: assertion,
      }),
    )
    return ((await response.json()) as { error?: string }).error
  }
  return { authorize, refresh, exchange, revoke }
}

describe('CIMD authorization', () => {
  it.each([claude, chatgpt])(
    'loads the exact $client_name profile once for concurrent requests',
    async (client) => {
      const { authorize } = start()
      const results = await Promise.all([authorize(client), authorize(client)])
      for (const response of results) {
        expect(response.status).toBe(200)
        const data = (await response.json()) as { url: string }
        const url = new URL(data.url, config.origin)
        expect(url.origin).toBe(config.origin)
        expect(url.pathname).toBe('/connect')
        expect(url.searchParams.get('client_id')).toBe(client.client_id)
      }
      expect(fixture.requests).toEqual([client.client_id])
    },
  )

  it.each([
    ['an unknown ID', claude.redirect_uris[0], 'https://other.invalid/client.json'],
    ['a client ID with a trailing slash', claude.redirect_uris[0], claude.client_id + '/'],
    ['a callback with a trailing slash', claude.redirect_uris[0] + '/', claude.client_id],
    ['the other callback', chatgpt.redirect_uris[0], claude.client_id],
  ] as const)('rejects %s locally before transport', async (_name, redirect, id) => {
    const response = await start().authorize(claude, redirect, id)
    expect(response.status).toBe(400)
    expect(response.headers.has('location')).toBe(false)
    expect(fixture.requests).toHaveLength(0)
  })

  it('enforces the exact callback again at exchange, before resolving a grant', async () => {
    const { exchange } = start()
    expect(await exchange(claude.redirect_uris[0] + '/')).toBe('invalid_client')
    expect(await exchange(chatgpt.redirect_uris[0])).toBe('invalid_client')
    expect(fixture.requests).toHaveLength(0)
  })

  it.each([
    ['changed client ID', { client_id: claude.client_id }],
    ['extra callback', { redirect_uris: [...chatgpt.redirect_uris, ...claude.redirect_uris] }],
    ['wrong method', { token_endpoint_auth_method: 'none' }],
    ['wrong key address', { jwks_uri: chatgpt.jwks_uri + '/' }],
    ['wrong signing algorithm', { token_endpoint_auth_signing_alg: 'ES256' }],
    ['inline keys', { jwks: { keys: [] } }],
    ['no refresh grant', { grant_types: ['authorization_code'] }],
    ['non-code response', { response_types: ['token'] }],
  ] as const)('blocks a ChatGPT document with %s', async (_case, changed) => {
    const { authorize } = start(() => Response.json({ ...chatgpt, ...changed }))
    const response = await authorize(chatgpt)
    expect(response.status).toBe(400)
    expect(response.headers.has('location')).toBe(false)
  })

  it('accepts Cursor metadata that lists the pinned callback among others', async () => {
    const { authorize } = start()
    const response = await authorize(cursor)
    expect(response.status).toBe(200)
    expect(fixture.requests).toEqual([cursor.client_id])
  })

  it('rejects another callback from the Cursor document before fetching it again', async () => {
    const { authorize } = start()
    expect((await authorize(cursor)).status).toBe(200)
    const response = await authorize(cursor, cursor.redirect_uris[1])
    expect(response.status).toBe(400)
    expect(response.headers.has('location')).toBe(false)
    expect(fixture.requests).toEqual([cursor.client_id])
  })

  it('rejects Cursor metadata that omits the pinned callback', async () => {
    const response = await start(() =>
      Response.json({ ...cursor, redirect_uris: [cursor.redirect_uris[1]] }),
    ).authorize(cursor)
    expect(response.status).toBe(400)
    expect(response.headers.has('location')).toBe(false)
  })

  it('requires the Claude document to remain a public client without a signing key', async () => {
    const response = await start(() =>
      Response.json({ ...claude, jwks_uri: chatgpt.jwks_uri }),
    ).authorize(claude)
    expect(response.status).toBe(400)
  })

  it.each([
    'redirect',
    'too large',
    'malformed',
    'empty',
    'unavailable',
    'invalid JSON',
    'incorrect media type',
    'uncached 304',
  ] as const)('rejects %s metadata', async (failure) => {
    const { authorize } = start(() => {
      if (failure === 'uncached 304') return new Response(null, { status: 304 })
      if (failure === 'empty') return new Response()
      if (failure === 'unavailable') throw new Error('Synthetic timeout')
      if (failure === 'invalid JSON')
        return new Response('{', { headers: { 'content-type': 'application/json' } })
      if (failure === 'incorrect media type') return new Response(JSON.stringify(claude))
      if (failure === 'redirect') return Response.redirect(claude.client_id)
      if (failure === 'too large')
        return Response.json({ ...claude, client_name: 'x'.repeat(6000) })
      return Response.json({})
    })
    const response = await authorize(claude)
    expect(response.status).toBe(400)
    expect(response.headers.has('location')).toBe(false)
  })
})

describe('ChatGPT assertions on a synthetic missing refresh grant', () => {
  it('requires a signed single-use assertion before grant lookup and fetches rotated keys', async () => {
    const { authorize, refresh } = start()
    await authorize(chatgpt)
    expect(await refresh()).toBe('invalid_client')
    const jwt = await fixture.assertion(endpoint)
    expect(await refresh(jwt)).toBe('invalid_grant')
    expect(await refresh(jwt)).toBe('invalid_client')
    fixture.rotate()
    expect(await refresh(await fixture.assertion(endpoint))).toBe('invalid_grant')
    expect(fixture.requests.filter((url) => url === chatgpt.jwks_uri)).toHaveLength(2)
  })

  it('rejects malformed assertions locally before fetching keys', async () => {
    expect(await start().refresh('not-a-jwt')).toBe('invalid_client')
    expect(fixture.requests).toHaveLength(0)
  })

  it('rejects non-RS256 authentication without consulting discovery', async () => {
    const assertion = await new SignJWT({
      sub: chatgpt.client_id,
      iss: chatgpt.client_id,
      aud: endpoint,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .sign(randomBytes(32))
    expect(await start().refresh(assertion)).toBe('invalid_client')
    expect(fixture.requests).toHaveLength(0)
  })

  it('rejects an assertion signed by an unrelated key', async () => {
    const { authorize, refresh } = start()
    await authorize(chatgpt)
    const unrelated = clientFixtures()
    expect(await refresh(await unrelated.assertion(endpoint))).toBe('invalid_client')
  })

  it('recognizes a used assertion after the issuer restarts', async () => {
    const { authorize, refresh } = start()
    await authorize(chatgpt)
    const assertion = await fixture.assertion(endpoint)
    expect(await refresh(assertion)).toBe('invalid_grant')
    expect(await start().refresh(assertion)).toBe('invalid_client')
  })

  it('rejects a redirected key set', async () => {
    const { authorize, refresh } = start((input) =>
      String(input) === chatgpt.jwks_uri
        ? Response.redirect(chatgpt.jwks_uri)
        : fixture.fetch(input),
    )
    await authorize(chatgpt)
    expect(await refresh(await fixture.assertion(endpoint))).toBe('invalid_client')
  })

  it('revalidates uncached metadata before admitting a refresh', async () => {
    let changed = false
    let loads = 0
    const { authorize, refresh } = start((input) => {
      if (String(input) !== chatgpt.client_id) return fixture.fetch(input)
      loads++
      return Response.json(
        changed ? { ...chatgpt, redirect_uris: claude.redirect_uris } : chatgpt,
        { headers: { 'cache-control': 'no-store' } },
      )
    })
    expect((await authorize(chatgpt)).status).toBe(200)
    const before = loads
    changed = true
    expect(await refresh(await fixture.assertion(endpoint))).toBe('invalid_client')
    expect(loads).toBeGreaterThan(before)
  })

  it('binds an assertion to the revocation endpoint, even for unknown tokens', async () => {
    const { authorize, revoke } = start()
    await authorize(chatgpt)
    expect(await revoke(await fixture.assertion(endpoint))).toBe('invalid_client')
    const assertion = await fixture.assertion(issuer + '/oauth2/revoke')
    expect(await revoke(assertion)).toBe('invalid_request')
    expect(await revoke(assertion)).toBe('invalid_client')
  })

  it.each([
    ['expired', { exp: 1 }],
    ['future issuance', { iat: Math.floor(Date.now() / 1000) + 3600 }],
    ['wrong audience', { aud: resource }],
    ['issuer-only audience', { aud: issuer }],
    ['crossed issuer', { iss: claude.client_id }],
    ['crossed subject', { sub: claude.client_id }],
    ['multiple audiences', { aud: Array.of(endpoint, resource) }],
    ['missing identifier', { jti: '' }],
  ] as const)('rejects %s assertions', async (_name, claims) => {
    const { authorize, refresh } = start()
    await authorize(chatgpt)
    expect(await refresh(await fixture.assertion(endpoint, claims))).toBe('invalid_client')
  })
})
