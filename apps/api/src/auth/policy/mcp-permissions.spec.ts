import { randomBytes } from 'node:crypto'
import { apiKeyCreateSchema } from '@open-calorie-tracker/shared'
import { expect, it } from 'vite-plus/test'
import { authorizeRequest } from '../oauth/consent/request.js'

const key = (operations: string[]) =>
  apiKeyCreateSchema.safeParse({ name: 'Assistant', expiresIn: '30d', operations })

const request = (scope: string) => {
  const origin = 'https://oct.invalid'
  return authorizeRequest(
    { origin, mode: 'granular' },
    new URLSearchParams({
      client_id: 'https://claude.ai/oauth/mcp-oauth-client-metadata',
      redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
      resource: origin + '/mcp',
      state: randomBytes(32).toString('base64url'),
      response_type: 'code',
      code_challenge_method: 'S256',
      code_challenge: randomBytes(32).toString('base64url'),
      scope,
    }),
  )
}

it('keeps a new MCP key limited to logging food', () => {
  expect(key(['log_food']).data).toMatchObject({ operations: ['log_food'] })
})

it('accepts weight history alone on OAuth without requiring meals', () => {
  expect(request('mcp:get_weight_history').scopes).toEqual(['mcp:get_weight_history'])
})

it('keeps water and product access independent on both paths', () => {
  const operations = ['log_water', 'get_product']
  expect(key(operations).data).toMatchObject({ operations })
  expect(request('mcp:log_water mcp:get_product').scopes).toEqual([
    'mcp:log_water',
    'mcp:get_product',
  ])
})

it('rejects empty, repeated and unknown permissions on both paths', () => {
  for (const operations of [[], ['log_water', 'log_water'], ['everything']]) {
    expect(key(operations).success).toBe(false)
    expect(() => request(operations.map((op) => 'mcp:' + op).join(' '))).toThrow()
  }
})
