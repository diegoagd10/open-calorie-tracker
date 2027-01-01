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
  {
    client_id: 'https://cursor.com/oauth/mcp-client.json',
    client_name: 'Cursor',
    redirect_uris: [
      'https://www.cursor.com/agents/mcp/oauth/callback',
      'https://www.cursor.com/bot/mcp/oauth/callback',
      'https://grok.com/connectors-oauth-exchange-code/',
      'http://localhost:8787/callback',
      'http://127.0.0.1:8787/callback',
    ],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  },
]

const dashboard = URL.parse(process.env.HERMES_DASHBOARD_URL ?? '')
if (
  dashboard?.protocol === 'https:' &&
  !dashboard.username &&
  !dashboard.password &&
  !dashboard.href.includes('?') &&
  !dashboard.href.includes('#') &&
  !dashboard.hostname.includes('*')
) {
  const base = dashboard.href.replace(/\/$/, '')
  APPS.push({
    client_id: `${base}/oauth/mcp-client`,
    client_name: 'Hermes Agent',
    redirect_uris: [`${base}/api/mcp/oauth/callback/calories`],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  })
}

export const appName = (id: string): string | undefined =>
  APPS.find(({ client_id }) => client_id === id)?.client_name

export const listedOutsideAppNames = (): string[] => APPS.map(({ client_name }) => client_name)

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
