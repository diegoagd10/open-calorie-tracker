import type { requireMcpAuth } from '@better-auth/mcp'
import type { Auth } from 'better-auth'

type McpAuth = Parameters<typeof requireMcpAuth>[0]

export type AuthService = Pick<Auth, 'handler' | 'options'> & {
  api: Pick<Auth['api'], 'getSession'>
  $context: Promise<Awaited<McpAuth['$context']> & Pick<Awaited<Auth['$context']>, 'secret'>>
}
