import { randomBytes } from 'node:crypto'
import { expect, it } from 'vite-plus/test'
import { authorizeRequest, continueRequest, finalCallback } from './request.js'
const clientId = 'https://claude.ai/oauth/mcp-oauth-client-metadata'
const callback = 'https://claude.ai/api/mcp/auth_callback'
const origin = 'https://oct.invalid'
const issuer = origin + '/api/auth'
const config = { origin, mode: 'append' as const }
const fields = {
  client_id: clientId,
  redirect_uri: callback,
  state: randomBytes(32).toString('base64url'),
  response_type: 'code',
  code_challenge_method: 'S256',
  code_challenge: randomBytes(32).toString('base64url'),
  resource: origin + '/mcp',
  scope: 'meals:read meals:append offline_access',
}
const valid = () => new URLSearchParams(fields)

it.each(Object.keys(fields))('rejects repeated %s', (key) => {
  const input = valid()
  input.append(key, input.get(key) ?? '')
  expect(() => authorizeRequest(config, input)).toThrow()
})

it('validates the private continuation and matches every protocol field', () => {
  const request = authorizeRequest(config, valid())
  const next = valid()
  next.set('prompt', 'consent')
  next.append('ba_param', 'scope')
  next.append('ba_param', 'resource')
  expect(continueRequest(config, next, request)).toEqual({ ...request, prompt: 'consent' })
  next.set('state', 'other')
  expect(() => continueRequest(config, next, request)).toThrow()
})

it.each(['iss', 'state', 'code'])(
  'requires a single matching %s on the returned callback',
  (key) => {
    const request = authorizeRequest(config, valid())
    const output = new URL(callback)
    output.search = new URLSearchParams({
      state: fields.state,
      iss: issuer,
      code: 'one',
    }).toString()
    expect(finalCallback(config, output.href, request).code).toBe('one')
    output.searchParams.append(key, 'two')
    expect(() => finalCallback(config, output.href, request)).toThrow()
    output.searchParams.delete(key)
    expect(() => finalCallback(config, output.href, request)).toThrow()
  },
)

it.each([
  callback + '/',
  callback + '#x',
  callback.replace('https://', 'https://user@'),
  callback.replace('claude.ai', 'other.invalid'),
])('rejects a modified callback before redirecting', (url) => {
  const request = authorizeRequest(config, valid())
  const target = new URL(url)
  target.search = new URLSearchParams({ state: fields.state, iss: issuer, code: 'one' }).toString()
  expect(() => finalCallback(config, target.href, request)).toThrow()
})

it('keeps the granular and legacy scope sets separate', () => {
  const granular = { origin, mode: 'granular' as const }
  const input = valid()
  expect(authorizeRequest(granular, input).scopes).toEqual(fields.scope.split(' '))
  input.set('scope', 'mcp:log_water')
  expect(authorizeRequest(granular, input).scopes).toEqual(['mcp:log_water'])
  for (const mode of ['read', 'append'] as const)
    expect(() => authorizeRequest({ origin, mode }, input)).toThrow()
  for (const scope of [
    'meals:read mcp:log_water',
    'mcp:log_water meals:append',
    'offline_access',
    'mcp:log_water mcp:log_water',
    'mcp:log_water mcp:unknown',
  ]) {
    input.set('scope', scope)
    expect(() => authorizeRequest(granular, input)).toThrow()
  }
})
