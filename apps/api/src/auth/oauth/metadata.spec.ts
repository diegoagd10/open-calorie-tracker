import { MCP_SCOPES } from '@open-calorie-tracker/shared'
import { expect, it } from 'vite-plus/test'
import { clientProfile } from './clients.js'
import { claude, chatgpt } from '../../../test/oauth-clients.js'
import { authorizationMetadata, resourceMetadata } from './metadata.js'

const origin = 'https://oct.invalid'
const issuer = origin + '/api/auth'
const methods = ['none', 'private_key_jwt']

it.each([
  { mode: 'granular', tools: MCP_SCOPES },
  { mode: 'read', tools: ['meals:read'] },
  { mode: 'append', tools: ['meals:read', 'meals:append'] },
] as const)('advertises only public endpoints and scopes in $mode mode', ({ mode, tools }) => {
  expect(resourceMetadata({ origin, mode })).toStrictEqual({
    resource: origin + '/mcp',
    authorization_servers: [issuer],
    bearer_methods_supported: ['header'],
    scopes_supported: tools,
  })
  expect(authorizationMetadata({ origin, mode })).toStrictEqual({
    issuer,
    authorization_endpoint: issuer + '/oauth2/authorize',
    token_endpoint: issuer + '/oauth2/token',
    revocation_endpoint: issuer + '/oauth2/revoke',
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
    token_endpoint_auth_methods_supported: methods,
    token_endpoint_auth_signing_alg_values_supported: ['RS256'],
    revocation_endpoint_auth_methods_supported: methods,
    revocation_endpoint_auth_signing_alg_values_supported: ['RS256'],
    scopes_supported: [...tools, 'offline_access'],
  })
})

it.each([claude, chatgpt])(
  'uses a local $client_name identity and the published callback',
  (client) => {
    expect(clientProfile(client.client_id)).toMatchObject({
      id: client.client_id,
      name: client.client_name,
      redirectUri: client.redirect_uris[0],
      method: client.token_endpoint_auth_method,
    })
    expect(clientProfile(client.client_id + '/')).toBeUndefined()
  },
)
