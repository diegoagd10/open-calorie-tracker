import { randomUUID } from 'node:crypto'
import { type Client, createClient } from '@libsql/client'
import {
  connectionToolsSchema,
  MCP_OPERATIONS,
  MCP_PERMISSIONS,
  type McpOperation,
  mcpScope,
} from '@open-calorie-tracker/shared'
import { chromium, type Browser, type Locator, type Page } from 'playwright'
import { afterAll, beforeAll, expect, it, onTestFinished } from 'vite-plus/test'
import { ConnectionStore } from '../../api/src/auth/oauth/connections/store'
import { profiles } from '../../api/src/auth/oauth/clients'
import { type UserId, userIdSchema } from '../../api/src/auth/policy/actors'
import type { Database } from '../../api/src/db/database'
import { MOBILE, alertIn, descriptionOf, eventually, textOf } from './browser'
import { SEEDED } from './fixtures'
import { connectDatabase, signedInPage } from './session'

let browser: Browser
let database: Database
let sqlite: Client
beforeAll(async () => {
  browser = await chromium.launch()
  database = await connectDatabase()
  sqlite = createClient({ url: `file:${SEEDED.databasePath}`, timeout: 5_000 })
})
afterAll(async () => {
  sqlite.close()
  database.close()
  await browser.close()
})

const url = SEEDED.webUrl + '/settings'
type Body = { tools: string[] }
const scopesOf = (tools: readonly McpOperation[]) => tools.map(mcpScope)
const FOOD_VIEW: McpOperation[] = ['get_meals', 'get_food_entry']
const CLAUDE_SCOPES = scopesOf(FOOD_VIEW)
const CHATGPT_SCOPES = [...scopesOf([...FOOD_VIEW, 'log_food']), 'offline_access']
const VIEW_TOOLS = MCP_OPERATIONS.filter((tool) => MCP_PERMISSIONS[tool].action === 'view')
const checked = (locator: Locator) =>
  locator.evaluate((input: HTMLInputElement) =>
    input.indeterminate ? 'mixed' : input.checked ? 'on' : 'off',
  )
// oxlint-disable-next-line local/no-comments
// The test API runs without OAuth, so it reports connections as read only and answers PATCH
// with 409. The API e2e tests cover that endpoint; here the same store write stands in for it.
const editableApi = async (page: Page, store: ConnectionStore, ownerId: UserId) => {
  await page.route('**/api/connections', async (route) => {
    const response = await route.fetch()
    const json = { ...((await response.json()) as object), editable: true }
    await route.fulfill({ response, json })
  })
  await page.route('**/api/connections/*', async (route) => {
    const request = route.request()
    if (request.method() !== 'PATCH') return route.fallback()
    const grantId = new URL(request.url()).pathname.split('/').at(-1) ?? ''
    const { tools } = connectionToolsSchema.parse(request.postDataJSON())
    const updated = await store.update(ownerId, grantId, tools)
    await route.fulfill({ status: updated ? 204 : 404 })
  })
}

const fixture = async (mobile = false, editable = true) => {
  const { context, page, username } = await signedInPage(browser, database, mobile ? MOBILE : {})
  onTestFinished(async () => {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await context.close()
  })
  const record = await database.db.query.users.findFirst({
    where: (users, { eq }) => eq(users.username, username),
  })
  const ownerId = userIdSchema.parse(record?.id)
  const store = new ConnectionStore(database)
  if (editable) await editableApi(page, store, ownerId)
  const approve = async (
    name: 'Claude' | 'ChatGPT',
    scopes = name === 'Claude' ? CLAUDE_SCOPES : CHATGPT_SCOPES,
  ) => {
    const clientId = profiles.find((profile) => profile.name === name)?.id
    if (!clientId) throw new Error('Fixture client missing')
    const query = randomUUID()
    const nonce = await store.issueIntent({ clientId, query })
    const sub = randomUUID()
    await store.consumeIntent(nonce)
    const id = await store.approve({ nonce, ownerId, sub, scopes })
    if (!id || !(await store.activate(clientId, sub))) throw new Error('Approval failed')
    const active = async () => Boolean(await store.current(clientId, sub))
    const granted = async () =>
      (await store.current(clientId, sub))?.scopes.filter((scope) => scope.startsWith('mcp:'))
    return Object.assign(active, { granted })
  }
  const section = page.getByRole('region', { name: 'Connected apps' })
  const open = () => section.getByRole('button', { name: 'Disconnect Claude' }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Disconnect Claude?' })
  const confirm = () => dialog.getByRole('button', { name: 'Disconnect', exact: true }).click()
  const matrix = section.getByRole('table', { name: 'Claude tool access' })
  const cell = (name: string) => matrix.getByRole('checkbox', { name, exact: true })
  const preset = (name: string) => section.getByRole('button', { name, exact: true })
  const patches = (): string[][] => {
    const bodies: string[][] = []
    page.on('request', (request) => {
      if (request.method() === 'PATCH') bodies.push((request.postDataJSON() as Body).tools)
    })
    return bodies
  }
  return { page, ownerId, section, approve, open, dialog, confirm, matrix, cell, preset, patches }
}

it.each([false, true])(
  'shows only the remaining grant after confirmation and reload (mobile %s)',
  async (mobile) => {
    const { page, section, approve, open, dialog, confirm } = await fixture(mobile)
    const claudeActive = await approve('Claude')
    const chatActive = await approve('ChatGPT')
    await page.goto(url)
    await section.waitFor()
    const item = section.getByRole('listitem').filter({ hasText: 'ChatGPT' })
    expect(await textOf(item)).toMatch(/Connected .+ · Expires .+ · Offline access/)
    expect(await textOf(item)).toContain('Changes apply to ChatGPT on its next request.')
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    await open()
    await dialog.getByRole('button', { name: 'Keep connected' }).click()
    expect(await claudeActive()).toBe(true)
    await open()
    await confirm()
    await expect.poll(claudeActive, eventually).toBe(false)
    await page.reload()
    await item.waitFor()
    expect(await section.getByRole('listitem').count()).toBe(1)
    expect(await chatActive()).toBe(true)
  },
)

it('hides an empty section while OAuth is off', async () => {
  const { page, section } = await fixture(false, false)
  const loaded = page.waitForResponse(SEEDED.webUrl + '/api/connections')
  await page.goto(url)
  expect(await (await loaded).json()).toMatchObject({ enabled: false, connections: [] })
  expect(await section.count()).toBe(0)
})

it('keeps a replaced connection visible after a stale confirmation', async () => {
  const { page, section, approve, open, dialog, confirm } = await fixture()
  await approve('Claude')
  await page.goto(url)
  await open()
  const active = await approve('Claude')
  const reload = page.waitForResponse(SEEDED.webUrl + '/api/connections')
  await confirm()
  await reload
  await dialog.waitFor({ state: 'hidden' })
  await section.getByText('Claude', { exact: true }).waitFor()
  expect(await active()).toBe(true)
})

it('keeps the confirmation open on failure and allows retry', async () => {
  const { page, approve, open, dialog, confirm } = await fixture()
  const active = await approve('Claude')
  await page.goto(url)
  await open()
  await page.route('**/api/connections/*', (route) => route.fulfill({ status: 502 }), { times: 1 })
  await confirm()
  await alertIn(dialog).waitFor()
  expect(await active()).toBe(true)
  await confirm()
  await dialog.waitFor({ state: 'hidden' })
  expect(await active()).toBe(false)
})

it('offers a reload after a failed list request', async () => {
  const { page, section, approve } = await fixture()
  await approve('ChatGPT')
  await page.route('**/api/connections', (route) => route.fulfill({ status: 502 }), { times: 1 })
  await page.goto(url)
  await alertIn(section).waitFor()
  await section.getByRole('button', { name: 'Try again' }).click()
  await section.getByText('ChatGPT', { exact: true }).waitFor()
})

it('shows the granted tools as switches and fits on mobile', async () => {
  const { page, matrix, cell, approve } = await fixture(true)
  await approve('Claude', [...scopesOf(['get_meals', 'log_water', 'get_weight_history'])])
  await page.goto(url)
  await matrix.waitFor()
  expect(await checked(cell('Food: View'))).toBe('mixed')
  expect(await cell('Food: View').locator('..').getAttribute('title')).toBe(
    'View meals for a day\nView individual food entries',
  )
  expect(await checked(cell('Water: Log'))).toBe('on')
  expect(await checked(cell('Weight: View'))).toBe('on')
  expect(await checked(cell('Food: Log'))).toBe('off')
  expect(await cell('Weight: Delete').count()).toBe(0)
  expect(await matrix.getByRole('checkbox').count()).toBe(14)
  const products = matrix.getByRole('row').filter({ hasText: 'Products' })
  expect(await products.getByRole('checkbox').count()).toBe(1)
  expect(await products.getByText('—').count()).toBe(3)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
})

it('sends the whole list in catalog order and keeps it after reload', async () => {
  const { page, matrix, cell, approve, patches } = await fixture()
  const claude = await approve('Claude')
  const sent = patches()
  await page.goto(url)
  await matrix.waitFor()
  await cell('Water: Log').click()
  await expect.poll(claude.granted, eventually).toStrictEqual(scopesOf([...FOOD_VIEW, 'log_water']))
  await cell('Food: View').click()
  await expect.poll(claude.granted, eventually).toStrictEqual(scopesOf(['log_water']))
  expect(sent).toStrictEqual([[...FOOD_VIEW, 'log_water'], ['log_water']])
  await page.reload()
  await matrix.waitFor()
  expect(await checked(cell('Water: Log'))).toBe('on')
  expect(await checked(cell('Food: View'))).toBe('off')
})

it('applies presets and marks the one that matches', async () => {
  const { page, matrix, cell, preset, approve } = await fixture()
  const claude = await approve('Claude')
  await page.goto(url)
  await matrix.waitFor()
  expect(await preset('Everything').getAttribute('aria-pressed')).toBe('false')
  expect(await preset('Read only').getAttribute('aria-pressed')).toBe('false')
  await preset('Everything').click()
  await expect.poll(claude.granted, eventually).toStrictEqual(scopesOf(MCP_OPERATIONS))
  expect(await preset('Everything').getAttribute('aria-pressed')).toBe('true')
  expect(await checked(cell('Food: Delete'))).toBe('on')
  await preset('Read only').click()
  await expect.poll(claude.granted, eventually).toStrictEqual(scopesOf(VIEW_TOOLS))
  expect(await preset('Read only').getAttribute('aria-pressed')).toBe('true')
  expect(await preset('Everything').getAttribute('aria-pressed')).toBe('false')
  await cell('Products: View').click()
  await expect.poll(claude.granted, eventually).not.toContain('mcp:get_product')
  expect(await preset('Read only').getAttribute('aria-pressed')).toBe('false')
})

it('keeps the last tool on and points to Disconnect', async () => {
  const { page, section, matrix, cell, approve } = await fixture()
  await approve('Claude', scopesOf(['get_daily_log']))
  await page.goto(url)
  await matrix.waitFor()
  expect(await cell('Daily log: View').isDisabled()).toBe(true)
  expect(await descriptionOf(cell('Daily log: View'))).toBe('To remove all access, disconnect.')
  expect(await cell('Food: View').isDisabled()).toBe(false)
  await cell('Food: View').click()
  expect(await cell('Daily log: View').isDisabled()).toBe(false)
  expect(await section.getByText('To remove all access, disconnect.').count()).toBe(0)
})

it('reverts a failed change and shows why', async () => {
  const { page, section, matrix, cell, approve } = await fixture()
  const claude = await approve('Claude')
  await page.goto(url)
  await matrix.waitFor()
  await page.route('**/api/connections/*', (route) => route.fulfill({ status: 502 }), { times: 1 })
  await cell('Water: Log').click()
  await alertIn(section).waitFor()
  expect(await textOf(alertIn(section))).toBe('Couldn’t update Claude’s access. Try again.')
  expect(await checked(cell('Water: Log'))).toBe('off')
  expect(await claude.granted()).toStrictEqual(CLAUDE_SCOPES)
  await cell('Water: Log').click()
  await alertIn(section).waitFor({ state: 'hidden' })
  await expect.poll(claude.granted, eventually).toContain('mcp:log_water')
})

it('sends the owner to log in when the session is gone', async () => {
  const { page, matrix, cell, approve } = await fixture()
  const claude = await approve('Claude')
  await page.goto(url)
  await matrix.waitFor()
  await page.context().clearCookies()
  await page.route('**/api/connections/*', (route) => route.fulfill({ status: 401 }))
  await cell('Water: Log').click()
  await page.waitForURL(`${SEEDED.webUrl}/login`)
  expect(await claude.granted()).toStrictEqual(CLAUDE_SCOPES)
})

it('shows the matrix read only when access cannot be edited', async () => {
  const { page, section, matrix, cell, approve, patches } = await fixture(false, false)
  await approve('Claude')
  const sent = patches()
  const loaded = page.waitForResponse(SEEDED.webUrl + '/api/connections')
  await page.goto(url)
  expect(await (await loaded).json()).toMatchObject({ enabled: false, editable: false })
  await matrix.waitFor()
  expect(await checked(cell('Food: View'))).toBe('on')
  for (const name of ['Food: View', 'Water: Log']) expect(await cell(name).isDisabled()).toBe(true)
  expect(await section.getByRole('button', { name: 'Everything' }).count()).toBe(0)
  expect(await section.getByRole('button', { name: 'Disconnect Claude' }).isEnabled()).toBe(true)
  expect(await textOf(section)).not.toContain('Changes apply')
  expect(sent).toStrictEqual([])
})

it('names only the approved tools, never legacy scopes', async () => {
  const { page, section, approve, open, dialog, confirm } = await fixture(true)
  const active = await approve('Claude', [...scopesOf(['get_weight_history']), 'offline_access'])
  await page.goto(url)
  await section.waitFor()
  const text = await textOf(section)
  expect(text).toContain('Offline access')
  expect(text).not.toMatch(/meals:|mcp:/i)
  await open()
  expect(await textOf(dialog)).not.toContain('meals')
  await confirm()
  await expect.poll(active, eventually).toBe(false)
})

type Changes = Partial<Record<McpOperation, boolean>>
type Reply = { status: number; json?: unknown }

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const changeGrant = async (ownerId: UserId, grantId: string, body: unknown): Promise<Reply> => {
  const { rows } = await sqlite.execute({
    sql: `SELECT scopes FROM oauth_connections
      WHERE owner_id=? AND grant_id=? AND revoked_at IS NULL AND sub IS NOT NULL`,
    args: [ownerId, grantId],
  })
  const stored = rows[0]?.['scopes']
  if (typeof stored !== 'string') return { status: 404 }
  const scopes = stored.split(' ')
  const { tools, changes } = body as { tools?: McpOperation[]; changes?: Changes }
  const next =
    tools ?? MCP_OPERATIONS.filter((tool) => changes?.[tool] ?? scopes.includes(mcpScope(tool)))
  if (next.length === 0) return { status: 409 }
  const offline = scopes.includes('offline_access') ? ['offline_access'] : []
  await sqlite.execute({
    sql: 'UPDATE oauth_connections SET scopes=? WHERE grant_id=?',
    args: [[...next.map(mcpScope), ...offline].join(' '), grantId],
  })
  return tools ? { status: 204 } : { status: 200, json: { tools: next } }
}

const grantOf = (url: string) => new URL(url).pathname.split('/').at(-1) ?? ''

const settingsServer = async (page: Page, ownerId: UserId, editable = true) => {
  await page.route(/\/api\/connections(\/tools)?$/, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const response = await route.fetch()
    const json = { ...((await response.json()) as object), enabled: true, editable }
    await route.fulfill({ response, json })
  })
  let queue: Promise<unknown> = Promise.resolve()
  await page.route('**/api/connections/*', async (route) => {
    const request = route.request()
    if (request.method() !== 'PATCH') return route.fallback()
    const reply = queue.then(() =>
      changeGrant(ownerId, grantOf(request.url()), request.postDataJSON()),
    )
    queue = reply.catch(() => {})
    await route.fulfill(await reply)
  })
}

const slowChanges = (page: Page, ms: number) =>
  page.route('**/api/connections/*', async (route) => {
    if (route.request().method() === 'PATCH') await sleep(ms)
    await route.fallback()
  })

it('#2 a stale second tab does not restore a tool the first tab turned off', async () => {
  const { page, ownerId, matrix, cell, approve } = await fixture(false, false)
  await settingsServer(page, ownerId)
  const claude = await approve('Claude', scopesOf(['get_meals', 'delete_water_entry']))
  await page.goto(url)
  await matrix.waitFor()
  const stale = await page.context().newPage()
  await settingsServer(stale, ownerId)
  await stale.goto(url)
  const staleLog = stale
    .getByRole('table', { name: 'Claude tool access' })
    .getByRole('checkbox', { name: 'Water: Log', exact: true })
  await staleLog.waitFor()
  await cell('Water: Delete').click()
  await expect.poll(claude.granted, eventually).toStrictEqual(scopesOf(['get_meals']))
  await staleLog.click()
  await expect.poll(claude.granted, eventually).toContain('mcp:log_water')
  expect(await claude.granted()).toStrictEqual(scopesOf(['get_meals', 'log_water']))
})

it('#5 reloading while changes are on their way keeps every change the switches showed', async () => {
  const { page, ownerId, matrix, cell, approve } = await fixture(false, false)
  await settingsServer(page, ownerId)
  const claude = await approve('Claude', scopesOf(['get_meals', 'delete_water_entry']))
  await slowChanges(page, 1500)
  await page.goto(url)
  await matrix.waitFor()
  await cell('Water: Log').click()
  await cell('Water: Delete').click()
  expect(await checked(cell('Water: Delete'))).toBe('off')
  await page.reload()
  await matrix.waitFor()
  await expect
    .poll(claude.granted, { timeout: 10_000, interval: 100 })
    .toStrictEqual(scopesOf(['get_meals', 'log_water']))
})

it('#6 a change the server saved shows as saved when its reply is lost', async () => {
  const { page, ownerId, section, matrix, cell, approve } = await fixture(false, false)
  await settingsServer(page, ownerId)
  const claude = await approve('Claude')
  await page.goto(url)
  await matrix.waitFor()
  await page.route(
    '**/api/connections/*',
    async (route) => {
      const request = route.request()
      await changeGrant(ownerId, grantOf(request.url()), request.postDataJSON())
      await route.fulfill({ status: 502 })
    },
    { times: 1 },
  )
  await cell('Water: Log').click()
  await alertIn(section).waitFor()
  expect(await claude.granted()).toContain('mcp:log_water')
  await expect.poll(() => checked(cell('Water: Log')), eventually).toBe('on')
})

it('#10 disconnecting another app keeps a pending change on screen', async () => {
  const { page, ownerId, section, matrix, cell, approve } = await fixture(false, false)
  await settingsServer(page, ownerId)
  const claude = await approve('Claude', scopesOf(['get_meals', 'delete_water_entry']))
  await approve('ChatGPT')
  await slowChanges(page, 2500)
  await page.goto(url)
  await matrix.waitFor()
  await cell('Water: Delete').click()
  await section.getByRole('button', { name: 'Disconnect ChatGPT' }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Disconnect ChatGPT?' })
  await dialog.getByRole('button', { name: 'Disconnect', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  await section.getByRole('listitem').filter({ hasText: 'ChatGPT' }).waitFor({ state: 'detached' })
  await matrix.waitFor()
  expect(await checked(cell('Water: Delete'))).toBe('off')
  await expect.poll(claude.granted, eventually).toStrictEqual(scopesOf(['get_meals']))
  expect(await checked(cell('Water: Delete'))).toBe('off')
})

it('#11 shows one switch per tool', async () => {
  const { page, matrix, cell, approve } = await fixture(false, false)
  await approve('Claude', scopesOf(['get_meals']))
  await page.goto(url)
  await matrix.waitFor()
  expect(await matrix.getByRole('checkbox').count()).toBe(MCP_OPERATIONS.length)
  expect(await checked(cell('Meals: View'))).toBe('on')
  expect(await checked(cell('Food: View'))).toBe('off')
})

it('#12 does not ask the owner to choose tools when the server does not allow changes', async () => {
  const { page, ownerId, section, matrix, approve } = await fixture(false, false)
  await settingsServer(page, ownerId, false)
  await approve('Claude')
  await page.goto(url)
  await matrix.waitFor()
  const text = await textOf(section)
  expect(text).toContain('Review which apps can access your account.')
  expect(text).not.toContain('Choose which tools each app can use.')
})
