const ACCESS = {
  'water:read': 'See your water.',
  'water:write': 'Log, change and delete water.',
} as const

export const SCOPES = Object.keys(ACCESS)

export const describeAccess = (scopes: string[]): string[] =>
  Object.entries(ACCESS).flatMap(([scope, label]) => (scopes.includes(scope) ? [label] : []))

const APPS = [
  {
    client_id: 'https://claude.ai/oauth/mcp-oauth-client-metadata',
    client_name: 'Claude',
    redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  },
  {
    client_id: 'https://claude.ai/oauth/claude-code-client-metadata',
    client_name: 'Claude Code',
    redirect_uris: ['http://localhost/callback', 'http://127.0.0.1/callback'],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    application_type: 'native',
  },
]

export const appName = (id: string): string | undefined =>
  APPS.find(({ client_id }) => client_id === id)?.client_name

export const readAppDocument = (address: Request | URL | string): Response => {
  const app = APPS.find(({ client_id }) => client_id === String(address))
  return new Response(app && JSON.stringify(app), {
    status: app ? 200 : 404,
    headers: { 'Content-Type': 'application/json' },
  })
}

export const mcpUrl = (): string | undefined => {
  const url = process.env.BETTER_AUTH_URL
  return url ? new URL('/mcp', url).toString() : undefined
}
