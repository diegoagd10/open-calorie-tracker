import type { ClientMetadataResourceFetch } from '@better-auth/oauth-provider'
import { SignJWT, exportJWK, generateKeyPair, type JWTPayload } from 'jose'
import { randomUUID } from 'node:crypto'

const standard = {
  grant_types: [
    'authorization_code',
    'refresh_token',
    'urn:ietf:params:oauth:grant-type:jwt-bearer',
  ],
  response_types: ['code'],
}
export const claude = {
  ...standard,
  client_id: 'https://claude.ai/oauth/mcp-oauth-client-metadata',
  client_uri: 'https://claude.ai',
  client_name: 'Claude',
  redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
  token_endpoint_auth_method: 'none',
} as const
export const cursor = {
  ...standard,
  client_id: 'https://cursor.com/oauth/mcp-client.json',
  client_name: 'Grok Bot / Cursor',
  redirect_uris: [
    'https://www.cursor.com/agents/mcp/oauth/callback',
    'https://cursor.com/agents/mcp/oauth/callback',
  ],
  token_endpoint_auth_method: 'none',
} as const
export const chatgpt = {
  ...standard,
  client_id: 'https://chatgpt.com/oauth/client.json',
  client_uri: 'https://chatgpt.com/',
  client_name: 'ChatGPT',
  redirect_uris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
  token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
  token_endpoint_auth_method: 'private_key_jwt',
  token_endpoint_auth_signing_alg: 'RS256',
  jwks_uri: 'https://chatgpt.com/oauth/jwks.json',
} as const

const newKey = async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const kid = randomUUID()
  return {
    kid,
    privateKey,
    publicKey: { ...(await exportJWK(publicKey)), kid, alg: 'RS256', use: 'sig' },
  }
}

export const clientFixtures = () => {
  let key: ReturnType<typeof newKey> | undefined
  const current = () => (key ??= newKey())
  const requests: string[] = []

  const fetch: ClientMetadataResourceFetch = async (input) => {
    const url = input instanceof Request ? input.url : String(input)
    requests.push(url)
    if (url === claude.client_id) return Response.json(claude)
    if (url === chatgpt.client_id) return Response.json(chatgpt)
    if (url === cursor.client_id) return Response.json(cursor)
    if (url === chatgpt.jwks_uri) return Response.json({ keys: [(await current()).publicKey] })
    throw new Error('Unexpected client metadata request')
  }

  const assertion = async (endpoint: string, overrides: JWTPayload = {}) => {
    const { kid, privateKey } = await current()
    const now = Math.floor(Date.now() / 1000)
    return new SignJWT({
      sub: chatgpt.client_id,
      iss: chatgpt.client_id,
      aud: endpoint,
      iat: now,
      exp: now + 60,
      jti: randomUUID(),
      ...overrides,
    })
      .setProtectedHeader({ alg: 'RS256', kid })
      .sign(privateKey)
  }

  const rotate = () => {
    key = newKey()
  }
  return { fetch, assertion, rotate, requests }
}
