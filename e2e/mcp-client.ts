import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { type APIRequestContext, type Page, expect } from '@playwright/test'
import { loginPage, registrationPage, homeTitle } from './auth'
import { SEPARATE_APP_URL } from './separate-app'
import type {
  AccessRequest,
  OutsideApp,
  RegisteringApp,
  Reply,
  TokenRequest,
  ToolCall,
  ToolInput,
  ToolResult,
} from './outside-app.model'
import { TIME_ZONE } from './clock'
import { Tokens } from './tokens.model'
import { ToolAnswer } from './tool-answer.model'
import { ToolList } from './tool-list.model'

export const MCP_URL = `${SEPARATE_APP_URL}/mcp`
const ALL_ACCESS =
  'food:read food:write water:read water:write weight:read weight:write goals:read goals:write offline_access'

export const CLAUDE: OutsideApp = {
  id: 'https://claude.ai/oauth/mcp-oauth-client-metadata',
  redirect: 'https://claude.ai/api/mcp/auth_callback',
}
export const CLAUDE_CODE: OutsideApp = {
  id: 'https://claude.ai/oauth/claude-code-client-metadata',
  redirect: 'http://localhost:43117/callback',
}
export const UNKNOWN_APP: OutsideApp = {
  id: 'https://outside-app.example/client',
  redirect: 'https://outside-app.example/back',
}
export const GROK_BOT = {
  name: 'Grok Bot',
  redirect: 'https://grok.example/back',
}
export const LOCAL_APP = {
  name: 'Local MCP',
  redirect: 'http://localhost:43118/callback',
}

export const register = async (page: Page): Promise<void> => {
  await page.goto(`${SEPARATE_APP_URL}/register`)
  await registrationPage(page).create.click()
  await expect(homeTitle(page)).toBeVisible()
}

export const accessRequest = (app: OutsideApp, scope: string = ALL_ACCESS): AccessRequest => {
  const verifier = randomBytes(32).toString('base64url')
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: app.id,
    redirect_uri: app.redirect,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    state: 'kept-by-the-app',
    scope,
    resource: MCP_URL,
  })
  return { url: `${SEPARATE_APP_URL}/api/auth/oauth2/authorize?${query}`, verifier }
}

export const openFromApp = async (page: Page, app: OutsideApp, url: string): Promise<void> => {
  const start = 'https://outside-app.example/'
  await page.route(start, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<a href="${url.replaceAll('&', '&amp;')}">Connect</a>`,
    }),
  )
  await page.route(`${app.redirect}**`, (route) => route.fulfill({ body: 'Back in the app' }))
  await page.goto(start)
  await page.getByRole('link', { name: 'Connect' }).click()
}

export const signInToConnect = async (
  page: Page,
  app: OutsideApp,
  scope?: string,
): Promise<string> => {
  const { url, verifier } = accessRequest(app, scope)
  await openFromApp(page, app, url)
  await loginPage(page).signIn.click()
  await expect(page).toHaveURL(/\/connect\?/)
  return verifier
}

export const returnedTo = async (page: Page, app: OutsideApp): Promise<URLSearchParams> => {
  await page.waitForURL(`${app.redirect}**`)
  const { searchParams } = new URL(page.url())
  expect(searchParams.get('state')).toBe('kept-by-the-app')
  return searchParams
}

export const registerClient = async (
  request: APIRequestContext,
  client: RegisteringApp,
): Promise<Reply> => {
  const answer = await request.post(`${SEPARATE_APP_URL}/api/auth/oauth2/register`, {
    data: {
      client_name: client.name,
      redirect_uris: [client.redirect],
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    },
  })
  return { status: answer.status(), challenge: '', body: await answer.text() }
}

export const requestTokens = async (
  request: APIRequestContext,
  form: TokenRequest,
): Promise<Reply> => {
  const answer = await request.post(`${SEPARATE_APP_URL}/api/auth/oauth2/token`, {
    form: { ...form, resource: MCP_URL },
  })
  return { status: answer.status(), challenge: '', body: await answer.text() }
}

export const allow = async (
  page: Page,
  request: APIRequestContext,
  app: OutsideApp,
  verifier: string,
): Promise<Tokens> => {
  await page.getByRole('button', { name: 'Allow' }).click()
  const code = (await returnedTo(page, app)).get('code')
  const answer = await requestTokens(request, {
    grant_type: 'authorization_code',
    client_id: app.id,
    redirect_uri: app.redirect,
    code: code ?? '',
    code_verifier: verifier,
  })
  expect(answer.status).toBe(200)
  return Tokens.parse(JSON.parse(answer.body))
}

export const connect = async (
  page: Page,
  request: APIRequestContext,
  app: OutsideApp,
  scope?: string,
): Promise<Tokens> => allow(page, request, app, await signInToConnect(page, app, scope))

export const callMcp = async (
  request: APIRequestContext,
  token: string | null,
  method: 'tools/list' | 'tools/call',
  params: ToolCall | null = null,
): Promise<Reply> => {
  const answer = await request.post(MCP_URL, {
    headers: {
      Accept: 'application/json, text/event-stream',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    data: { jsonrpc: '2.0', id: 1, method, params: params ?? {} },
  })
  const text = await answer.text()
  return {
    status: answer.status(),
    challenge: answer.headers()['www-authenticate'] ?? '',
    body: /^data: (.*)$/m.exec(text)?.[1] ?? text,
  }
}

export const listTools = async (
  request: APIRequestContext,
  token: string,
): Promise<ToolList['result']['tools']> => {
  const answer = await callMcp(request, token, 'tools/list')
  expect(answer.status).toBe(200)
  return ToolList.parse(JSON.parse(answer.body)).result.tools
}

export const callTool = async (
  request: APIRequestContext,
  token: string,
  name: string,
  input: ToolInput,
): Promise<ToolResult> => {
  const answer = await callMcp(request, token, 'tools/call', { name, arguments: input })
  expect(answer.status).toBe(200)
  const { isError = false, content } = ToolAnswer.parse(JSON.parse(answer.body)).result
  return { failed: isError, text: content.map(({ text }) => text).join('') }
}

export const logWater = (
  request: APIRequestContext,
  token: string,
  amount: number,
  requestId: string = randomUUID(),
): Promise<ToolResult> =>
  callTool(request, token, 'log_water', { amount, requestId, timeZone: TIME_ZONE })
