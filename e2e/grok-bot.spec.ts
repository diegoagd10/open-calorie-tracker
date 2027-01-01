import { expect, test } from './auth'
import {
  CURSOR,
  GROK_BOT,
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

const GROK = {
  id: CURSOR.id,
  redirect: 'https://grok.com/connectors-oauth-exchange-code/',
}
const DESKTOP = {
  id: CURSOR.id,
  redirect: 'http://localhost:8787/callback',
}
const LOOPBACK = {
  id: CURSOR.id,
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
  const verifier = await signInToConnect(page, CURSOR)
  await expect(page.getByRole('heading', { name: 'Connect Cursor?' })).toBeVisible()
  await expect(
    page.getByRole('list', { name: 'What Cursor can reach' }).getByRole('listitem'),
  ).toContainText(CURSOR_AREAS)
  await expect(page.getByText('You will return to www.cursor.com.')).toBeVisible()
  const tokens = await allow(page, request, CURSOR, verifier)
  expect((await listTools(request, tokens.access_token)).map(({ name }) => name).sort()).toEqual(
    ALL_TOOLS,
  )
  const saved = LoggedWater.parse(
    JSON.parse((await logWater(request, tokens.access_token, 16)).text),
  )
  expect(saved.amount).toBe(16)
  await page.goto(`${SEPARATE_APP_URL}/water`)
  const entries = page.getByRole('list', { name: 'Water you drank' }).getByRole('listitem')
  await expect(entries).toHaveCount(1)
  await expect(entries).toContainText('16 fl oz')
  await page.goto(`${SEPARATE_APP_URL}/settings`)
  await expect(
    page.getByRole('link', { name: 'Grok Bot Cursor · Food, water, weight, goals: on' }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: 'Claude Not connected' })).toBeVisible()
  await page.goto(`${SEPARATE_APP_URL}/grok-bot`)
  await expect(page.getByRole('heading', { level: 1, name: 'Grok Bot' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'What Grok Bot can reach' })).toBeVisible()
  await expect(
    page.getByRole('list', { name: 'What Grok Bot can reach' }).getByRole('listitem'),
  ).toContainText(CURSOR_AREAS)
  await expect(page.getByRole('heading', { name: 'What Claude can reach' })).toHaveCount(0)
})

test('Grok Bot with only water access gets the water tools', async ({ page, request }, info) => {
  await using _app = await startSeparateApp(info.outputPath('app.sqlite'), SEPARATE_APP_URL)
  await register(page)
  const verifier = await signInToConnect(page, CURSOR, 'water:read water:write offline_access')
  await expect(page.getByRole('heading', { name: 'Connect Cursor?' })).toBeVisible()
  await expect(
    page.getByRole('list', { name: 'What Cursor can reach' }).getByRole('listitem'),
  ).toContainText(['Sees your water. Saves the amount you tell it.'])
  await expect(
    page.getByRole('list', { name: 'What Cursor can reach' }).getByRole('listitem'),
  ).toHaveCount(1)
  const tokens = await allow(page, request, CURSOR, verifier)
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
    expect((await listTools(request, tokens.access_token)).map(({ name }) => name).sort()).toEqual(
      ALL_TOOLS,
    )
  })
}

for (const [name, client] of [
  ['another client', { ...CURSOR, id: `${CURSOR.id}-other` }],
  ['another host', { ...CURSOR, redirect: CURSOR.redirect.replace('www.cursor.', 'other.') }],
  ['another path', { ...CURSOR, redirect: `${CURSOR.redirect}-other` }],
  [
    'a redirect query',
    { ...CURSOR, redirect: `${CURSOR.redirect}?next=https://other.example.com` },
  ],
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
