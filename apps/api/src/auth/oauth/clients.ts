import { createCimdClientDiscovery } from '@better-auth/cimd'
import { fetchClientMetadataResource } from '@better-auth/cimd/node'
import type { ClientDiscovery, ClientMetadataResourceFetch } from '@better-auth/oauth-provider'
import { decodeJwt, decodeProtectedHeader } from 'jose'
import { z } from 'zod'

export const profiles = [
  {
    id: 'https://claude.ai/oauth/mcp-oauth-client-metadata',
    name: 'Claude',
    redirectUri: 'https://claude.ai/api/mcp/auth_callback',
    method: 'none',
  },
  {
    id: 'https://chatgpt.com/oauth/client.json',
    name: 'ChatGPT',
    redirectUri: 'https://chatgpt.com/connector_platform_oauth_redirect',
    method: 'private_key_jwt',
  },
  {
    id: 'grok-bot',
    name: 'Grok Bot',
    redirectUri: 'https://www.cursor.com/agents/mcp/oauth/callback',
    method: 'none',
  },
  {
    id: 'https://cursor.com/oauth/mcp-client.json',
    name: 'Grok Bot / Cursor',
    redirectUri: 'https://www.cursor.com/agents/mcp/oauth/callback',
    method: 'none',
    redirects: 'included',
  },
] as const

export type ClientProfile = (typeof profiles)[number]
export const clientProfile = (id: string) => profiles.find((client) => client.id === id)
const metadataProfile = (id: string) =>
  profiles.find((client) => client.id === id && client.id.startsWith('https://'))

const keys = 'https://chatgpt.com/oauth/jwks.json'
const listedRedirects = (client: ClientProfile) =>
  'redirects' in client
    ? z.array(z.string()).refine((uris) => uris.includes(client.redirectUri))
    : z.tuple([z.literal(client.redirectUri)])

const documentSchema = (client: ClientProfile) => {
  const signed = client.method === 'private_key_jwt'
  return z.object({
    client_id: z.literal(client.id),
    redirect_uris: listedRedirects(client),
    token_endpoint_auth_method: z.literal(client.method),
    jwks: z.never().optional(),
    jwks_uri: signed ? z.literal(keys) : z.never().optional(),
    token_endpoint_auth_signing_alg: signed ? z.literal('RS256') : z.never().optional(),
    grant_types: z
      .array(z.string())
      .refine(
        (grants) => grants.includes('authorization_code') && grants.includes('refresh_token'),
      ),
    response_types: z.tuple([z.literal('code')]),
  })
}

const CIMD_BYTES = 5 * 1024

const validateDocument = async (response: Response, client: ClientProfile) => {
  const reader = response.body?.getReader()
  if (!reader) throw new Error('Missing client metadata')
  const bytes = new Uint8Array(CIMD_BYTES)
  let offset = 0
  for (;;) {
    const chunk = await reader.read()
    if (chunk.done) break
    const value: unknown = chunk.value
    if (!(value instanceof Uint8Array) || offset + value.byteLength > bytes.length) {
      await reader.cancel()
      throw new Error('Client metadata exceeds the CIMD size limit')
    }
    bytes.set(value, offset)
    offset += value.byteLength
  }
  const document = bytes.subarray(0, offset)
  documentSchema(client).parse(JSON.parse(new TextDecoder().decode(document)))
  return new Response(document, { headers: response.headers })
}

const clientTransport =
  (
    fetchResource: ClientMetadataResourceFetch = fetchClientMetadataResource,
  ): ClientMetadataResourceFetch =>
  async (input, init) => {
    const id = input instanceof Request ? input.url : String(input)
    const client = metadataProfile(id)
    if (!client && id !== keys) throw new Error('Unexpected client metadata URL')
    const response = await fetchResource(input, { ...init, redirect: 'error' })
    if (response.redirected) throw new Error('Client metadata cannot redirect')
    if (!client || response.status !== 200) return response
    return validateDocument(response, client)
  }

export const clientDiscovery = (transport?: ClientMetadataResourceFetch): ClientDiscovery => {
  const allowed = (id: string) => metadataProfile(id) !== undefined
  const discovery = createCimdClientDiscovery({
    metadataProfile: 'mcp-2026-07-28',
    isMetadataDocumentUrlAllowed: allowed,
    fetchClientMetadataResource: clientTransport(transport),
    maxCacheEntries: profiles.length,
    metadataRevalidationInterval: '5m',
  })
  const resolving = new Map<string, ReturnType<ClientDiscovery['resolve']>>()
  return {
    ...discovery,
    matches: allowed,
    async resolve(ctx, id, existing) {
      if (existing?.disabled) return null
      const active = resolving.get(id)
      if (active) return active
      const pending = discovery.resolve(ctx, id, existing)
      resolving.set(id, pending)
      try {
        return await pending
      } finally {
        resolving.delete(id)
      }
    },
  }
}

const requestSchema = z.object({
  client_id: z.string(),
  redirect_uri: z.string().optional(),
  grant_type: z.string().optional(),
  client_assertion: z.string().optional(),
})

const matchesEndpoint = (assertion: string, endpoint: string) => {
  try {
    const { aud, iat } = decodeJwt(assertion)
    const exact = Array.isArray(aud) ? aud.length === 1 && aud[0] === endpoint : aud === endpoint
    return (
      exact &&
      decodeProtectedHeader(assertion).alg === 'RS256' &&
      (iat === undefined || iat <= Math.floor(Date.now() / 1000))
    )
  } catch {
    return false
  }
}

export const matchesClientRequest = (origin: string, path: string, input: unknown) => {
  const parsed = requestSchema.safeParse(input)
  if (!parsed.success) return false
  const { client_id, redirect_uri, grant_type, client_assertion } = parsed.data
  const client = clientProfile(client_id)
  if (!client) return false
  const authorize = path === '/oauth2/authorize'
  if (
    (authorize || grant_type === 'authorization_code' || redirect_uri !== undefined) &&
    redirect_uri !== client.redirectUri
  )
    return false
  if (authorize || client.method === 'none') return client_assertion === undefined
  return (
    client_assertion !== undefined && matchesEndpoint(client_assertion, origin + '/api/auth' + path)
  )
}
