import type { requireMcpAuth } from '@better-auth/mcp'
import type { OAuthClient } from '@better-auth/oauth-provider'
import type { Auth } from 'better-auth'

type McpAuth = Parameters<typeof requireMcpAuth>[0]

export type PublicClientQuery = { client_id: string }

export type PublicClientRequest = { headers: Headers; query: PublicClientQuery }

export type PublicClient = Pick<OAuthClient, 'client_name'>

export type AuthService = Pick<Auth, 'handler' | 'options'> & {
  api: Pick<Auth['api'], 'getSession'> & {
    getOAuthClientPublic: (input: PublicClientRequest) => Promise<PublicClient>
  }
  $context: Promise<Awaited<McpAuth['$context']> & Pick<Awaited<Auth['$context']>, 'secret'>>
}
