import { expect, test } from './auth'
import {
  accessRequest,
  allow,
  callMcp,
  listTools,
  logWater,
  openFromApp,
  register,
  signInToConnect,
} from './mcp-client'
import { SEPARATE_APP_URL, startSeparateApp } from './separate-app'
import { LoggedWater } from './logged-water.model'

const CLIENT_ID = 'https://cursor.com/oauth/mcp-client.json'
const WEB = {
  id: CLIENT_ID,
  redirect: 'https://www.cursor.com/agents/mcp/oauth/callback',
}
const GROK_BOT = {
  id: CLIENT_ID,
  redirect: 'https://www.cursor.com/bot/mcp/oauth/callback',
}
const GROK = {
  id: CLIENT_ID,
  redirect: 'https://grok.com/connectors-oauth-exchange-code/',
}
const DESKTOP = {
  id: CLIENT_ID,
  redirect: 'http://localhost:8787/callback',
}
const LOOPBACK = {
  id: CLIENT_ID,
  redirect: 'http://127.0.0.1:8787/callback',
}
const ALL_TOOLS = [
  'delete_recipe',
  'delete_water_entry',
  'find_foods',
  'get_goals',
  'get_meals',
  'get_water_log',
  'get_weight_log',
  'log_water',
  'log_weigh_in',
  'preview_food_change',
  'save_food_change',
  'save_food_deletion',
  'save_recipe',
  'set_daily_goal',
  'set_weight_goal',
  'update_water_entry',
]
const CURSOR_AREAS = [
  'Sees your food. Shows you each change in the chat first.',
  'Sees your water. Saves the amount you tell it.',
  'Sees your weight. Saves the weight you tell it.',
  'Sees your goals. Shows you each change in the chat first.',
]

test.use({ storedPasskey: false })

test('Grok Bot gets the approved tools for every area and can log water', async ({
  page,
  request,
}, info) => {
  await using _app = await startSeparateApp(info.outputPath('app.sqlite'), SEPARATE_APP_URL)
  await register(page)
  const challenge = await callMcp(request, null, 'tools/list')
  expect(challenge.status).toBe(401)
  expect(challenge.challenge).toContain('resource_metadata=')
  const verifier = await signInToConnect(page, WEB)
  await expect(page.getByRole('heading', { name: 'Connect Cursor?' })).toBeVisible()
  await expect(
    page.getByRole('list', { name: 'What Cursor can reach' }).getByRole('listitem'),
  ).toContainText(CURSOR_AREAS)
  await expect(page.getByText('You will return to www.cursor.com.')).toBeVisible()
  const tokens = await allow(page, request, WEB, verifier)
  expect(
    (await listTools(request, tokens.access_token)).map(({ name }) => name).sort(),
  ).toEqual(ALL_TOOLS)
  const saved = LoggedWater.parse(
    JSON.parse((await logWater(request, tokens.access_token, 16)).text),
  )
  expect(saved.amount).toBe(16)
  await page.goto(`${SEPARATE_APP_URL}/water`)
  const entries = page.getByRole('list', { name: 'Water you drank' }).getByRole('listitem')
  await expect(entries).toHaveCount(1)
  await expect(entries).toContainText('16 fl oz')
  await page.goto(`${SEPARATE_APP_URL}/claude`)
  await expect(page.getByRole('heading', { name: 'What Cursor can reach' })).toBeVisible()
  await expect(
    page.getByRole('list', { name: 'What Cursor can reach' }).getByRole('listitem'),
  ).toContainText(CURSOR_AREAS)
})

test('Grok Bot with only water access gets the water tools', async ({ page, request }, info) => {
  await using _app = await startSeparateApp(info.outputPath('app.sqlite'), SEPARATE_APP_URL)
  await register(page)
  const verifier = await signInToConnect(page, WEB, 'water:read water:write offline_access')
  await expect(page.getByRole('heading', { name: 'Connect Cursor?' })).toBeVisible()
  await expect(
    page.getByRole('list', { name: 'What Cursor can reach' }).getByRole('listitem'),
  ).toContainText(['Sees your water. Saves the amount you tell it.'])
  await expect(
    page.getByRole('list', { name: 'What Cursor can reach' }).getByRole('listitem'),
  ).toHaveCount(1)
  const tokens = await allow(page, request, WEB, verifier)
  expect((await listTools(request, tokens.access_token)).map(({ name }) => name)).toEqual([
    'get_water_log',
    'log_water',
    'update_water_entry',
    'delete_water_entry',
  ])
})

for (const [surface, client, host] of [
  ['Grok Bot', GROK_BOT, 'www.cursor.com'],
  ['Grok', GROK, 'grok.com'],
  ['the desktop app', DESKTOP, 'localhost'],
  ['the desktop loopback address', LOOPBACK, '127.0.0.1'],
] as const) {
  test(`asks before connecting Cursor from ${surface}`, async ({ page, request }, info) => {
    await using _app = await startSeparateApp(info.outputPath('app.sqlite'), SEPARATE_APP_URL)
    await register(page)
    const verifier = await signInToConnect(page, client)
    await expect(page.getByRole('heading', { level: 1, name: 'Connect Cursor?' })).toBeVisible()
    await expect(
      page.getByRole('list', { name: 'What Cursor can reach' }).getByRole('listitem'),
    ).toContainText(CURSOR_AREAS)
    await expect(page.getByText(`You will return to ${host}.`)).toBeVisible()
    const tokens = await allow(page, request, client, verifier)
    expect(
      (await listTools(request, tokens.access_token)).map(({ name }) => name).sort(),
    ).toEqual(ALL_TOOLS)
  })
}

for (const [name, client] of [
  ['another client', { ...WEB, id: `${CLIENT_ID}-other` }],
  ['another host', { ...WEB, redirect: WEB.redirect.replace('www.cursor.', 'other.') }],
  ['another path', { ...WEB, redirect: `${WEB.redirect}-other` }],
  ['a redirect query', { ...WEB, redirect: `${WEB.redirect}?next=https://other.example.com` }],
] as const) {
  test(`Cursor refuses ${name}`, async ({ page }, info) => {
    await using app = await startSeparateApp(info.outputPath('app.sqlite'), SEPARATE_APP_URL)
    await register(page)
    const { url } = accessRequest(client)
    const response = await page.request.get(url, { maxRedirects: 0 })
    const location = new URL(response.headers().location ?? '/', app.url)
    expect(location.origin).toBe(app.url)
    expect(location.pathname).not.toBe('/connect')
    expect(location.searchParams.has('code')).toBe(false)
    await openFromApp(page, client, url)
    await expect(page).toHaveURL((address) => address.origin === app.url)
    await expect(page).not.toHaveURL(/\/connect|[?&](code|sig)=/)
  })
}
