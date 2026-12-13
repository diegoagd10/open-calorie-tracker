import { mcp, requireMcpAuth } from '@better-auth/mcp'
import { betterAuth } from 'better-auth'
import { toNodeHandler } from 'better-auth/node'
import { jwt } from 'better-auth/plugins'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { z } from 'zod'

export const origin = 'http://127.0.0.1:5310'
export const resource = origin + '/v1/mcp'
export const callback = origin + '/callback'
const read = 'daily-log:read'
const email = 'ana@example.invalid'
const tool = 'get_daily_log'

const requestBody = z.intersection(
  z.object({ jsonrpc: z.literal('2.0'), id: z.union([z.string(), z.int()]).optional() }),
  z.discriminatedUnion('method', [
    z.object({ method: z.literal('initialize'), params: z.record(z.string(), z.unknown()) }),
    z.object({ method: z.literal('notifications/initialized') }),
    z.object({ method: z.literal('ping') }),
    z.object({ method: z.literal('tools/list') }),
    z.object({
      method: z.literal('tools/call'),
      params: z.object({
        name: z.literal(tool),
        arguments: z.object({ date: z.string(), timeZone: z.string() }),
      }),
    }),
  ]),
)

const list = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string(), z.int()]),
  result: z.object({ tools: z.array(z.looseObject({ name: z.string() })) }),
})

async function forward(request: Request, api: string, key: string) {
  const parsed = requestBody.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return new Response(null, { status: 403 })
  const upstream = await fetch(api + '/v1/mcp', {
    method: 'POST',
    redirect: 'error',
    headers: {
      authorization: 'Bearer ' + key,
      accept: 'application/json, text/event-stream',
      'content-type': 'application/json',
    },
    body: JSON.stringify(parsed.data),
  })
  if (!upstream.ok || parsed.data.method !== 'tools/list' || upstream.status === 202)
    return upstream
  const reply = list.parse(await upstream.json())
  reply.result.tools = reply.result.tools.filter((entry) => entry.name === tool)
  return Response.json(reply)
}

function screen(login: boolean, redirect: string) {
  const fields = login
    ? '<h1>Sign in as Ana</h1><label>Gateway password<input name="password" type="password" required autocomplete="current-password"></label><button>Sign in</button>'
    : `<h1>Allow access to your daily log?</h1><p>The client at <b>${new URL(redirect).hostname}</b> can read your food, water and daily goals, even when you are away. It cannot change entries or see weight records.</p><button value="allow">Allow read access</button> <button value="deny">Cancel</button>`
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>Open Calorie Tracker</title>
    <style>body{font:18px/1.5 system-ui;color:#17352f;background:#f1f6f2;margin:12vh auto;padding:1em;max-width:28em}
      form{padding:2em;background:white;border-radius:1em}h1{font-size:1.55em;line-height:1.2}
      input,button{font:inherit;padding:.45em .8em;border:1px solid #859d8c;border-radius:.4em}
      input{display:block;margin:.5em 0 1em;width:100%;box-sizing:border-box}
      button{color:white;background:#126652;cursor:pointer}button+button{background:white;color:#17352f}</style>
    <form method="post"><strong>Open Calorie Tracker · Local gateway</strong>${fields}<output></output></form>
    <script>
      document.querySelector('form').onsubmit = async event => {
        event.preventDefault()
        const credentials = ${login ? "{email:'" + email + "', password:event.target.elements.password.value}" : "{accept:event.submitter.value === 'allow'}"}
        const response = await fetch('/api/auth/${login ? 'sign-in/email' : 'oauth2/consent'}', {
          method:'POST', headers:{'content-type':'application/json',accept:'application/json'},
          body:JSON.stringify({...credentials, oauth_query: location.search.slice(1)})
        })
        const data = await response.json()
        if(response.ok && data.redirect && data.url) location.assign(data.url)
        else document.querySelector('output').textContent = 'Unable to continue. Try again.'
      }
    </script></html>`,
    {
      headers: {
        'content-type': 'text/html',
        'cache-control': 'no-store',
        'referrer-policy': 'no-referrer',
        'x-frame-options': 'DENY',
      },
    },
  )
}

export async function gateway(api: string, key: string, password: string, redirect = callback) {
  const auth = betterAuth({
    baseURL: origin,
    secret: randomBytes(32).toString('hex'),
    emailAndPassword: { enabled: true },
    disabledPaths: ['/token'],
    plugins: [
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        resource,
        loginPage: '/login',
        consentPage: '/consent',
        scopes: [read, 'offline_access'],
        advertisedMetadata: { token_endpoint_auth_methods_supported: ['none'] },
        grantTypes: ['authorization_code', 'refresh_token'],
        refreshTokenReuseInterval: 0,
        validateRedirectUri: (uri, _registered, valid) => valid && uri === redirect,
      }),
    ],
  })
  const {
    response: { user },
    headers,
  } = await auth.api.signUpEmail({ returnHeaders: true, body: { email, password, name: 'Ana' } })
  const client = await auth.api.createOAuthClient({
    headers: {
      cookie: headers
        .getSetCookie()
        .map((line) => line.split(';')[0])
        .join('; '),
    },
    body: {
      client_name: 'Local MCP client',
      redirect_uris: [redirect],
      application_type: redirect === callback ? 'native' : 'web',
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      scope: read + ' offline_access',
    },
  })
  const protectedRoute = requireMcpAuth(
    auth,
    (request, claims) => {
      if (claims.sub !== user.id || claims['azp'] !== client.client_id)
        return new Response(null, { status: 403 })
      return forward(request, api, key)
    },
    { resource, requiredScopes: [read] },
  )

  const routes = new Set([
    '/api/auth/sign-in/email',
    '/api/auth/oauth2/consent',
    '/api/auth/oauth2/token',
    '/api/auth/oauth2/authorize',
    '/api/auth/jwks',
    '/api/auth/oauth2/revoke',
    '/api/auth/oauth2/introspect',
  ])
  const handler = toNodeHandler(async (req) => {
    const { pathname } = new URL(req.url)
    if (pathname === '/v1/mcp')
      return req.method === 'POST' ? protectedRoute(req) : new Response(null, { status: 405 })
    if (routes.has(pathname) || pathname.startsWith('/.well-known/')) return auth.handler(req)
    if (req.method === 'GET') {
      if (pathname === '/login' || pathname === '/consent')
        return screen(pathname === '/login', redirect)
      if (pathname === '/callback')
        return new Response('Return to the local MCP client.', {
          headers: { 'cache-control': 'no-store' },
        })
    }
    return new Response(null, { status: 404 })
  })
  const server = createServer((req, res) => {
    if (
      'http://' + req.headers.host !== origin ||
      (req.headers.origin && req.headers.origin !== origin)
    ) {
      res.writeHead(400).end()
      return
    }
    void handler(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(502)
      res.end()
    })
  })
  server.listen(5310, '127.0.0.1')
  await once(server, 'listening')
  return { server, clientId: client.client_id }
}
