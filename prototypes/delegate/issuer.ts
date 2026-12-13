import { oauthProvider } from '@better-auth/oauth-provider'
import { betterAuth, type BetterAuthOptions } from 'better-auth'
import { getMigrations } from 'better-auth/db/migration'
import { toNodeHandler } from 'better-auth/node'
import { jwt } from 'better-auth/plugins'
import type { DatabaseSync } from 'node:sqlite'
import { once } from 'node:events'
import { createServer } from 'node:http'

export const issuer = 'http://127.0.0.1:5330'
export const resource = 'http://127.0.0.1:5331/v1/mcp'
const redirect = process.env['OCT_CALLBACK']
if (redirect) {
  const url = new URL(redirect)
  if (url.protocol !== 'https:' || url.origin + url.pathname !== redirect)
    throw new Error('OCT_CALLBACK expects a canonical HTTPS callback without query or fragment')
}
export const callback = redirect ?? 'http://127.0.0.1:5333/return'
export const read = 'daily-log:read'
export const scopes = [read, 'offline_access']

const screen = (consent: boolean) => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Open Calorie Tracker | Delegate</title>
<style>
body { background:#f2f7f6; color:#122f35; font:18px/1.6 system-ui; margin:0; display:grid; min-height:100vh; place-items:center }
main { max-width:420px; background:white; padding:38px; border:1px solid #dfeae5; border-radius:18px; box-shadow:0 5px 25px #1535350d }
small { font-weight:650; color:#007564 }
h1 {font-size:30px; line-height:1.25}
button,input { font:inherit; padding:9px 14px; border-radius:8px; border:1px solid #ced9d6 }
button { background:#007564; color:white; cursor:pointer }
button[value="deny"] { background:white; color:#355 }
input { display:block; margin:5px 0 15px }
</style>
<main>
<small>OPEN CALORIE TRACKER &nbsp; / &nbsp; MCP</small>
<form>
${
  consent
    ? `<h1>Allow Local Reader to view your daily log?</h1>
<p>Signed in to Delegate</p>
<p>Local Reader can view your meals, water, and daily goals. It can refresh access while you are away.</p>
<p>It cannot add, change, or delete entries.</p>
<button value="allow">Allow access</button> <button value="deny">Deny</button>`
    : `<h1>Sign in to Delegate</h1>
<label>Email<input name="email" type="email" required></label>
<label>Password<input name="password" type="password" required></label>
<button>Sign in</button>`
}
</form>
<output></output>
</main>
<script>
const oauth_query = location.search.slice(1)
history.replaceState(null, '', location.pathname)
document.querySelector('form').onsubmit = async event => {
  event.preventDefault()
  const body = ${consent ? "{accept: event.submitter.value === 'allow'}" : 'Object.fromEntries(new FormData(event.target))'}
  const response = await fetch('/api/auth/${consent ? 'oauth2/consent' : 'sign-in/email'}', {
    method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({...body, oauth_query})
  })
  const result = await response.json()
  if (response.ok && result.url) location.assign(result.url)
  else document.querySelector('output').textContent = 'Could not continue.'
}
</script>
</html>`

export async function createIssuer(database: DatabaseSync, secret: string) {
  const options = {
    database,
    baseURL: issuer,
    secret,
    disabledPaths: ['/token'],
    emailAndPassword: { enabled: true },
    plugins: [
      jwt({ jwt: { issuer }, disableSettingJwtHeader: true }),
      oauthProvider({
        scopes,
        loginPage: '/login',
        consentPage: '/consent',
        resources: [resource],
        accessTokenExpiresIn: 120,
      }),
    ],
  } satisfies BetterAuthOptions
  const version = database.prepare('PRAGMA user_version').get()?.['user_version']
  if (version === 0) {
    const migrations = await getMigrations(options)
    await migrations.runMigrations()
    database.exec('PRAGMA user_version = 1')
  } else if (version !== 1) throw new Error('Unsupported issuer schema')
  const auth = betterAuth(options)
  const register = async (email: string, password: string) => {
    const {
      response: { user },
      headers,
    } = await auth.api.signUpEmail({
      returnHeaders: true,
      body: { email, password, name: 'Delegate owner' },
    })
    const client = await auth.api.adminCreateOAuthClient({
      headers: {
        cookie: headers
          .getSetCookie()
          .map((c) => c.split(';')[0])
          .join('; '),
      },
      body: {
        client_name: 'Local Reader',
        application_type: redirect ? 'web' : 'native',
        redirect_uris: [callback],
        token_endpoint_auth_method: 'none',
        require_pkce: true,
        grant_types: ['authorization_code', 'refresh_token'],
        scope: scopes.join(' '),
        resources: [resource],
      },
    })
    return { subject: user.id, clientId: client.client_id }
  }
  const handler = toNodeHandler(auth)
  const server = createServer(async (req, res) => {
    const path = req.url?.split('?')[0]
    if (path === '/login' || path === '/consent') {
      res.writeHead(200, {
        'Content-Type': 'text/html',
        'X-Frame-Options': 'DENY',
        'Cache-Control': 'no-store',
      })
      res.end(screen(path === '/consent'))
    } else if (path === '/.well-known/oauth-authorization-server') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(await auth.api.getOAuthServerConfig()))
    } else if (
      /^\/api\/auth\/(jwks|get-session|sign-in\/email|oauth2\/(authorize|consent|token|revoke))$/.test(
        path ?? '',
      )
    ) {
      await handler(req, res)
    } else {
      res.writeHead(404).end()
    }
  })
  return {
    register,
    listen: async () => {
      server.listen(5330, '127.0.0.1')
      await once(server, 'listening')
      return server
    },
  }
}
