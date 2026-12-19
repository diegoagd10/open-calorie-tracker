import { randomUUID } from 'node:crypto'
import { type Client, createClient } from '@libsql/client'
import {
  connectionChangesSchema,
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
import {
  MOBILE,
  actionResult,
  alertIn,
  descriptionOf,
  eventually,
  isServerAction,
  routeActions,
  textOf,
} from './browser'
import { receivedRequests } from './fault-proxy'
import { SEEDED, signAccessToken } from './fixtures'
import { connectDatabase, setSessionCookie, signedInPage } from './session'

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
type Changes = Partial<Record<McpOperation, boolean>>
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
// with 409. The API e2e tests cover that endpoint; here a write to the same grant stands in for it.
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
  const { changes } = connectionChangesSchema.parse(body)
  const next = MCP_OPERATIONS.filter((tool) => changes[tool] ?? scopes.includes(mcpScope(tool)))
  if (next.length === 0) return { status: 409 }
  const offline = scopes.includes('offline_access') ? ['offline_access'] : []
  await sqlite.execute({
    sql: 'UPDATE oauth_connections SET scopes=? WHERE grant_id=?',
    args: [[...next.map(mcpScope), ...offline].join(' '), grantId],
  })
  return { status: 200, json: { tools: next } }
}

const grantOf = (url: string) => new URL(url).pathname.split('/').at(-1) ?? ''

type Hop = { before?: number; after?: number; lose?: boolean }
type Traffic = { plan: Hop[]; served: number }

const settingsServer = async (
  page: Page,
  ownerId: UserId,
  editable = true,
  traffic: Traffic = { plan: [], served: 0 },
) => {
  await page.route('**/api/connections/tools', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const response = await route.fetch()
    const json = { ...((await response.json()) as object), enabled: true, editable }
    await route.fulfill({ response, json })
  })
  let queue: Promise<unknown> = Promise.resolve()
  await page.route('**/api/connections/*', async (route) => {
    const request = route.request()
    if (request.method() !== 'PATCH') return route.fallback()
    const { before = 0, after = 0, lose = false } = traffic.plan.shift() ?? {}
    await sleep(before)
    const reply = queue.then(() =>
      changeGrant(ownerId, grantOf(request.url()), request.postDataJSON()),
    )
    queue = reply.catch(() => {})
    const result = await reply
    await sleep(after)
    await (lose ? route.abort('failed') : route.fulfill(result)).catch(() => {})
    traffic.served += 1
  })
  return traffic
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
  const traffic: Traffic = { plan: [], served: 0 }
  if (editable) await settingsServer(page, ownerId, true, traffic)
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
  const patches = () => {
    const bodies: { changes: Changes }[] = []
    page.on('request', (request) => {
      if (request.method() === 'PATCH') bodies.push(request.postDataJSON() as { changes: Changes })
    })
    return bodies
  }
  const tab = async (target: Page) => {
    const matrix = target
      .getByRole('region', { name: 'Connected apps' })
      .getByRole('table', { name: 'Claude tool access' })
    await target.goto(url)
    await matrix.waitFor()
    return (name: string) => matrix.getByRole('checkbox', { name, exact: true })
  }
  const controls = { section, approve, open, dialog, confirm, matrix, cell, preset, patches }
  return { page, ownerId, username, traffic, tab, ...controls }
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
  const loaded = page.waitForResponse(SEEDED.webUrl + '/api/connections/tools')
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
  const reload = page.waitForResponse(SEEDED.webUrl + '/api/connections/tools')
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
  await routeActions(page, (route) => route.fulfill({ status: 502 }), { times: 1 })
  await confirm()
  await alertIn(dialog).waitFor()
  expect(await active()).toBe(true)
  await confirm()
  await dialog.waitFor({ state: 'hidden' })
  expect(await active()).toBe(false)
})

it('disconnects with one action call even on a double click', async () => {
  const { page, approve, open, dialog } = await fixture()
  const active = await approve('Claude')
  await page.goto(url)
  await open()
  const calls: unknown[][] = []
  let release = () => {}
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  await routeActions(page, async (route, args) => {
    calls.push(args)
    await released
    await route.continue()
  })
  await dialog.getByRole('button', { name: 'Disconnect', exact: true }).dblclick()
  expect(await dialog.getByRole('button', { name: 'Keep connected' }).isDisabled()).toBe(true)
  release()
  await dialog.waitFor({ state: 'hidden' })
  expect(calls).toHaveLength(1)
  expect(await active()).toBe(false)
})

it('refuses a tampered grant id without disconnecting anything', async () => {
  const { page, username, approve, open, dialog, confirm } = await fixture()
  const active = await approve('Claude')
  await page.goto(url)
  await open()
  await routeActions(page, (route) => route.continue({ postData: JSON.stringify(['../tools']) }), {
    times: 1,
  })
  const answer = page.waitForResponse((response) => isServerAction(response.request()))
  await confirm()
  expect(await actionResult(await answer)).toEqual({ status: 'invalid' })
  await alertIn(dialog).waitFor()
  expect(await active()).toBe(true)
  expect(
    (await receivedRequests(SEEDED.proxyUrl, username)).filter((request) =>
      request.startsWith('DELETE '),
    ),
  ).toEqual([])
})

it('sends the owner to log in when the session ends before disconnecting', async () => {
  const { page, approve, open, confirm } = await fixture()
  const active = await approve('Claude')
  await page.goto(url)
  await open()
  await setSessionCookie(page.context(), await signAccessToken(Math.floor(Date.now() / 1000) - 60))
  await confirm()
  await page.waitForURL(`${SEEDED.webUrl}/login`)
  expect(await active()).toBe(true)
})

it('no longer disconnects through DELETE /api/connections/:id', async () => {
  const { page, approve } = await fixture()
  await approve('Claude')
  await page.goto(url)
  const status = await page.evaluate(async () => {
    const tools = (await (await fetch('/api/connections/tools')).json()) as {
      connections: { grantId: string }[]
    }
    const grantId = tools.connections[0]?.grantId ?? ''
    return (await fetch(`/api/connections/${grantId}`, { method: 'DELETE' })).status
  })
  expect(status).toBe(405)
})

it('no longer lists connections through GET /api/connections', async () => {
  const { page, matrix, approve } = await fixture()
  await approve('Claude')
  await page.goto(url)
  await matrix.waitFor()
  const statuses = await page.evaluate(async () =>
    Promise.all(
      ['/api/connections', '/api/connections/tools'].map(
        async (path) => (await fetch(path, { cache: 'no-store' })).status,
      ),
    ),
  )
  expect(statuses).toEqual([404, 200])
})

it('offers a reload after a failed list request', async () => {
  const { page, section, approve } = await fixture()
  await approve('ChatGPT')
  await page.route('**/api/connections/tools', (route) => route.fulfill({ status: 502 }), {
    times: 1,
  })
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
  expect(await checked(cell('Meals: View'))).toBe('on')
  expect(await cell('Meals: View').locator('..').getAttribute('title')).toBe('View meals for a day')
  expect(await checked(cell('Food: View'))).toBe('off')
  expect(await checked(cell('Water: Log'))).toBe('on')
  expect(await checked(cell('Weight: View'))).toBe('on')
  expect(await checked(cell('Food: Log'))).toBe('off')
  expect(await cell('Weight: Delete').count()).toBe(0)
  const products = matrix.getByRole('row').filter({ hasText: 'Products' })
  expect(await products.getByRole('checkbox').count()).toBe(1)
  expect(await products.getByText('—').count()).toBe(3)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
})

it('sends only what changed and keeps it after reload', async () => {
  const { page, matrix, cell, approve, patches } = await fixture()
  const claude = await approve('Claude')
  const sent = patches()
  await page.goto(url)
  await matrix.waitFor()
  await cell('Water: Log').click()
  await expect.poll(claude.granted, eventually).toStrictEqual(scopesOf([...FOOD_VIEW, 'log_water']))
  await cell('Food: View').click()
  await expect.poll(claude.granted, eventually).toStrictEqual(scopesOf(['get_meals', 'log_water']))
  expect(sent).toStrictEqual([
    { changes: { log_water: true } },
    { changes: { get_food_entry: false } },
  ])
  await page.reload()
  await matrix.waitFor()
  expect(await checked(cell('Water: Log'))).toBe('on')
  expect(await checked(cell('Food: View'))).toBe('off')
})

it('sends an access change with keepalive so it outlives the page', async () => {
  const { page, matrix, cell, approve } = await fixture()
  const claude = await approve('Claude')
  await page.addInitScript(() => {
    const sent: { method: string; keepalive: boolean }[] = []
    Object.assign(window, { sentRequests: sent })
    const original = window.fetch
    window.fetch = (input, init) => {
      sent.push({ method: init?.method ?? 'GET', keepalive: init?.keepalive === true })
      return original(input, init)
    }
  })
  await page.goto(url)
  await matrix.waitFor()
  await cell('Water: Log').click()
  await expect.poll(claude.granted, eventually).toContain('mcp:log_water')
  const sent = await page.evaluate(
    () => (window as unknown as { sentRequests: { method: string }[] }).sentRequests,
  )
  expect(sent.filter(({ method }) => method === 'PATCH')).toStrictEqual([
    { method: 'PATCH', keepalive: true },
  ])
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
  await cell('Meals: View').click()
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
  const loaded = page.waitForResponse(SEEDED.webUrl + '/api/connections/tools')
  await page.goto(url)
  expect(await (await loaded).json()).toMatchObject({ enabled: false, editable: false })
  await matrix.waitFor()
  expect(await checked(cell('Food: View'))).toBe('on')
  for (const name of ['Meals: View', 'Water: Log']) expect(await cell(name).isDisabled()).toBe(true)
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
  const reloaded = page.waitForResponse(SEEDED.webUrl + '/api/connections/tools')
  await cell('Water: Log').click()
  await reloaded
  expect(await claude.granted()).toContain('mcp:log_water')
  await expect.poll(() => checked(cell('Water: Log')), eventually).toBe('on')
  expect(await alertIn(section).count()).toBe(0)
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

const settles = { timeout: 10_000, interval: 100 }

it('second review #3 a switch turned on then off ends off', async () => {
  const { page, matrix, cell, approve, traffic } = await fixture()
  const claude = await approve('Claude', scopesOf(['get_meals']))
  await page.goto(url)
  await matrix.waitFor()
  traffic.plan.push({ before: 1200 })
  await cell('Water: Delete').click()
  await cell('Water: Delete').click()
  await expect.poll(() => traffic.served, settles).toBe(2)
  expect({ server: await claude.granted(), page: await checked(cell('Water: Delete')) }).toEqual({
    server: scopesOf(['get_meals']),
    page: 'off',
  })
})

it('second review #3 choosing Everything then Read only ends read only', async () => {
  const { page, matrix, preset, approve, traffic } = await fixture()
  const claude = await approve('Claude', scopesOf(['get_meals']))
  await page.goto(url)
  await matrix.waitFor()
  traffic.plan.push({ before: 1200 })
  await preset('Everything').click()
  await preset('Read only').click()
  await expect.poll(() => traffic.served, settles).toBe(2)
  expect({
    server: await claude.granted(),
    readOnly: await preset('Read only').getAttribute('aria-pressed'),
  }).toEqual({ server: scopesOf(VIEW_TOOLS), readOnly: 'true' })
})

it('second review #4 replies arriving out of order leave the switches equal to the server', async () => {
  const { page, matrix, cell, approve, traffic } = await fixture()
  const claude = await approve('Claude', scopesOf(['get_meals', 'log_water']))
  await page.goto(url)
  await matrix.waitFor()
  traffic.plan.push({ after: 1200 })
  await cell('Water: Log').click()
  await cell('Water: Delete').click()
  await expect.poll(() => traffic.served, settles).toBe(2)
  await sleep(300)
  expect({ server: await claude.granted(), page: await checked(cell('Water: Delete')) }).toEqual({
    server: scopesOf(['get_meals', 'delete_water_entry']),
    page: 'on',
  })
})

it('second review #5 reloading while a change is on its way shows what the server ends with', async () => {
  const { page, matrix, cell, approve, traffic } = await fixture()
  const claude = await approve('Claude', scopesOf(['get_meals', 'delete_water_entry']))
  await page.goto(url)
  await matrix.waitFor()
  traffic.plan.push({ before: 1500 })
  await cell('Water: Delete').click()
  await page.reload()
  await matrix.waitFor()
  await expect.poll(() => traffic.served, settles).toBeGreaterThan(0)
  await expect
    .poll(async () => [await claude.granted(), await checked(cell('Water: Delete'))], settles)
    .toEqual([scopesOf(['get_meals']), 'off'])
})

it('second review #5 reloading right after each click, over 100 ms of latency, shows what the server ends with', async () => {
  const { page, matrix, cell, approve, traffic } = await fixture()
  const claude = await approve('Claude', scopesOf(['get_meals']))
  await page.goto(url)
  await matrix.waitFor()
  const differs: number[] = []
  for (let attempt = 0; attempt < 10; attempt++) {
    const served = traffic.served
    traffic.plan.push({ before: 100 })
    await cell('Water: Delete').click()
    await page.reload()
    await matrix.waitFor()
    await expect.poll(() => traffic.served, settles).toBeGreaterThan(served)
    const same = async () =>
      (await claude.granted())?.includes('mcp:delete_water_entry') ===
      ((await checked(cell('Water: Delete'))) === 'on')
    await expect
      .poll(same, { timeout: 1_500, interval: 100 })
      .toBe(true)
      .catch(() => differs.push(attempt))
    await page.goto(url)
    await matrix.waitFor()
  }
  expect(differs).toEqual([])
}, 120_000)

it('second review #6 a saved change whose reply is lost is not reported as failed', async () => {
  const { page, section, matrix, cell, approve, traffic } = await fixture()
  const claude = await approve('Claude', scopesOf(['get_meals']))
  await page.goto(url)
  await matrix.waitFor()
  traffic.plan.push({ lose: true })
  await cell('Water: Delete').click()
  await expect.poll(() => traffic.served, settles).toBe(1)
  await sleep(1_000)
  expect({
    server: await claude.granted(),
    page: await checked(cell('Water: Delete')),
    alerts: await alertIn(section).allInnerTexts(),
  }).toEqual({ server: scopesOf(['get_meals', 'delete_water_entry']), page: 'on', alerts: [] })
})

it('second review #6 following the advice after a lost reply keeps the change', async () => {
  const { page, section, matrix, cell, approve, traffic } = await fixture()
  const claude = await approve('Claude', scopesOf(['get_meals']))
  await page.goto(url)
  await matrix.waitFor()
  traffic.plan.push({ lose: true })
  const reloaded = page.waitForResponse(
    (response) => response.url().endsWith('/api/connections/tools'),
    { timeout: 10_000 },
  )
  await cell('Water: Delete').click()
  await reloaded
  await expect.poll(() => checked(cell('Water: Delete')), eventually).toBe('on')
  if ((await alertIn(section).count()) > 0) await cell('Water: Delete').click()
  await expect.poll(() => traffic.served, settles).toBeGreaterThan(0)
  await sleep(500)
  expect(await claude.granted()).toStrictEqual(scopesOf(['get_meals', 'delete_water_entry']))
})

it('second review #7 a tab that regains focus shows current access', async () => {
  const { page, ownerId, cell, approve, tab } = await fixture()
  const claude = await approve('Claude', scopesOf(['get_meals', 'delete_water_entry']))
  await tab(page)
  const other = await page.context().newPage()
  await settingsServer(other, ownerId)
  const otherCell = await tab(other)
  await otherCell('Water: Delete').click()
  await expect.poll(claude.granted, eventually).toStrictEqual(scopesOf(['get_meals']))
  await page.bringToFront()
  await page.evaluate(() => {
    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect.poll(() => checked(cell('Water: Delete')), eventually).toBe('off')
})

it('second review #10 a change refused because the app reconnected says so', async () => {
  const { page, section, matrix, cell, approve } = await fixture()
  const tools = scopesOf(['get_meals', 'delete_water_entry'])
  await approve('Claude', tools)
  await page.goto(url)
  await matrix.waitFor()
  const reconnected = await approve('Claude', tools)
  await cell('Water: Delete').click()
  await expect
    .poll(() => alertIn(section).allInnerTexts(), eventually)
    .toEqual(['Claude reconnected. Showing its current access.'])
  expect(await reconnected.granted()).toStrictEqual(tools)
  await expect.poll(() => checked(cell('Water: Delete')), eventually).toBe('on')
})

it('second review control: presets from a stale tab set every tool', async () => {
  const { page, ownerId, approve, tab } = await fixture()
  const claude = await approve('Claude', scopesOf(['get_meals']))
  await tab(page)
  const presetIn = (target: Page, name: string) =>
    target
      .getByRole('region', { name: 'Connected apps' })
      .getByRole('button', { name, exact: true })
  await presetIn(page, 'Read only').click()
  await expect.poll(claude.granted, eventually).toStrictEqual(scopesOf(VIEW_TOOLS))
  const other = await page.context().newPage()
  await settingsServer(other, ownerId)
  await tab(other)
  await presetIn(other, 'Everything').click()
  await expect.poll(claude.granted, eventually).toStrictEqual(scopesOf(MCP_OPERATIONS))
  await presetIn(page, 'Read only').click()
  await expect.poll(claude.granted, eventually).toStrictEqual(scopesOf(VIEW_TOOLS))
})
