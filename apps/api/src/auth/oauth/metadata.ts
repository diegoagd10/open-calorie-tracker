import { MCP_SCOPES } from '@open-calorie-tracker/shared'
import type { IssuerConfig } from '../../config/oauth.js'
import { profiles } from './clients.js'

type PublicConfig = Pick<IssuerConfig, 'origin' | 'mode'>

const toolScopes = ({ mode }: PublicConfig) => {
  if (mode === 'granular') return MCP_SCOPES
  return mode === 'append' ? ['meals:read', 'meals:append'] : ['meals:read']
}

export const issuerScopes = (config: PublicConfig) => [
  ...toolScopes(config),
  ...(config.mode === 'granular' ? ['meals:read', 'meals:append'] : []),
  'offline_access',
]

export const resourceMetadata = (config: PublicConfig) => ({
  resource: config.origin + '/mcp',
  authorization_servers: [config.origin + '/api/auth'],
  bearer_methods_supported: ['header'],
  scopes_supported: toolScopes(config),
})

export const authorizationMetadata = (config: PublicConfig) => {
  const issuer = config.origin + '/api/auth'
  const methods = [...new Set(profiles.map((client) => client.method))]
  return {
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
    scopes_supported: [...toolScopes(config), 'offline_access'],
  }
}
