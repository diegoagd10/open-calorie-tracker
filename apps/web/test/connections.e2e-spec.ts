import { randomUUID } from 'node:crypto'
import { chromium, type Browser } from 'playwright'
import { afterAll, beforeAll, expect, it, onTestFinished } from 'vite-plus/test'
import { ConnectionStore } from '../../api/src/auth/oauth/connections/store'
import { profiles } from '../../api/src/auth/oauth/clients'
import { userIdSchema } from '../../api/src/auth/policy/actors'
import type { Database } from '../../api/src/db/database'
import { MOBILE, alertIn, eventually, textOf } from './browser'
import { SEEDED } from './fixtures'
import { connectDatabase, signedInPage } from './session'

let browser: Browser
let database: Database
beforeAll(async () => {
  browser = await chromium.launch()
  database = await connectDatabase()
})
afterAll(async () => {
  database.close()
  await browser.close()
})

const url = SEEDED.webUrl + '/settings'
const fixture = async (mobile = false) => {
  const { context, page, username } = await signedInPage(browser, database, mobile ? MOBILE : {})
  onTestFinished(() => context.close())
  const record = await database.db.query.users.findFirst({
    where: (users, { eq }) => eq(users.username, username),
  })
  const ownerId = userIdSchema.parse(record?.id)
  const store = new ConnectionStore(database)
  const approve = async (
    name: 'Claude' | 'ChatGPT',
    scopes = name === 'Claude' ? ['meals:read'] : ['meals:read', 'meals:append', 'offline_access'],
  ) => {
    const clientId = profiles.find((profile) => profile.name === name)?.id
    if (!clientId) throw new Error('Fixture client missing')
    const query = randomUUID()
    const nonce = await store.issueIntent({ clientId, query })
    const sub = randomUUID()
    await store.consumeIntent(nonce)
    const id = await store.approve({ nonce, ownerId, sub, scopes })
    if (!id || !(await store.activate(clientId, sub))) throw new Error('Approval failed')
    return async () => Boolean(await store.current(clientId, sub))
  }
  const section = page.getByRole('region', { name: 'Connected apps' })
  const open = () => section.getByRole('button', { name: 'Disconnect Claude' }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Disconnect Claude?' })
  const confirm = () => dialog.getByRole('button', { name: 'Disconnect', exact: true }).click()
  return { page, section, approve, open, dialog, confirm }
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
    expect(await textOf(item)).toContain('Read and log meals')
    expect(await textOf(item)).toContain('Offline access')
    expect(await textOf(item)).toMatch(/Connected .+Expires/)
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
  const { page, section } = await fixture()
  const loaded = page.waitForResponse(SEEDED.webUrl + '/api/connections')
  await page.goto(url)
  expect(await (await loaded).json()).toStrictEqual({ enabled: false, connections: [] })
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

it('lists only the operations approved by the owner on mobile', async () => {
  const { page, section, approve, open, dialog, confirm } = await fixture(true)
  const active = await approve('Claude', [
    'mcp:get_weight_history',
    'mcp:log_water',
    'offline_access',
  ])
  await page.goto(url)
  await section.waitFor()
  const text = await textOf(section)
  expect(text).toContain('View weight history')
  expect(text).toContain('Log water')
  expect(text).toContain('Offline access')
  expect(text).not.toMatch(/meals|food|mcp:/i)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await open()
  expect(await textOf(dialog)).not.toContain('meals')
  await confirm()
  await expect.poll(active, eventually).toBe(false)
})
