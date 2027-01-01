import { expect, test } from './auth'
import {
  CLAUDE,
  CLAUDE_CODE,
  CURSOR,
  HERMES,
  HERMES_DASHBOARD,
  connect,
  register,
} from './mcp-client'
import { SEPARATE_APP_URL, startSeparateApp } from './separate-app'

test.use({ storedPasskey: false })

test('lists each outside app on Settings and opens that app page', async ({
  page,
  request,
}, info) => {
  await using _app = await startSeparateApp(
    info.outputPath('app.sqlite'),
    SEPARATE_APP_URL,
    '',
    0,
    HERMES_DASHBOARD,
  )
  await register(page)
  await page.goto(`${SEPARATE_APP_URL}/settings`)

  await expect(page.getByRole('link', { name: 'Claude Not connected' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Claude Code Not connected' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Hermes Agent Not connected' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Grok Bot Not connected' })).toBeVisible()

  await connect(page, request, CLAUDE)
  await connect(page, request, HERMES, 'water:read water:write offline_access')
  await connect(page, request, CURSOR)
  await connect(page, request, CLAUDE_CODE, 'food:read food:write offline_access')
  await page.goto(`${SEPARATE_APP_URL}/settings`)

  await expect(
    page.getByRole('link', { name: 'Claude Food, water, weight, goals: on' }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: 'Claude Code Food: on' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Hermes Agent Water: on' })).toBeVisible()
  await expect(
    page.getByRole('link', { name: 'Grok Bot Cursor · Food, water, weight, goals: on' }),
  ).toBeVisible()

  await page.getByRole('link', { name: 'Claude Food, water, weight, goals: on' }).click()
  await expect(page).toHaveURL(`${SEPARATE_APP_URL}/claude`)
  await expect(page.getByRole('heading', { level: 1, name: 'Claude' })).toBeVisible()
  await expect(
    page.getByText(
      'You say yes in the chat with Claude, never here. Here you choose what it can reach.',
    ),
  ).toBeVisible()
  await expect(
    page.getByRole('list', { name: 'What Claude can reach' }).getByRole('listitem'),
  ).toHaveCount(4)
  await expect(page.getByRole('heading', { name: 'What Hermes Agent can reach' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'What Grok Bot can reach' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Connect Claude' })).toBeVisible()
  await page.getByRole('link', { name: 'Back' }).click()

  await page.getByRole('link', { name: 'Hermes Agent Water: on' }).click()
  await expect(page).toHaveURL(`${SEPARATE_APP_URL}/hermes-agent`)
  await expect(page.getByRole('heading', { level: 1, name: 'Hermes Agent' })).toBeVisible()
  await expect(
    page.getByText(
      'You say yes in the chat with Hermes Agent, never here. Here you choose what it can reach.',
    ),
  ).toBeVisible()
  await expect(
    page.getByRole('list', { name: 'What Hermes Agent can reach' }).getByRole('listitem'),
  ).toContainText(['Sees your water. Saves the amount you tell it.'])
  await expect(page.getByRole('heading', { name: 'What Claude can reach' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Connect Hermes Agent' })).toBeVisible()
  await page.getByRole('switch', { name: 'Water' }).click()
  await expect(
    page.getByRole('list', { name: 'What Hermes Agent can reach' }).getByRole('listitem').first(),
  ).toContainText('Hermes Agent can’t see or change your water.')
  await page.getByRole('link', { name: 'Back' }).click()
  await expect(
    page.getByRole('link', { name: 'Claude Food, water, weight, goals: on' }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: 'Hermes Agent Water: on' })).toHaveCount(0)

  await page.getByRole('link', { name: 'Grok Bot Cursor · Food, water, weight, goals: on' }).click()
  await expect(page).toHaveURL(`${SEPARATE_APP_URL}/grok-bot`)
  await expect(page.getByRole('heading', { level: 1, name: 'Grok Bot' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'What Grok Bot can reach' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Connect Grok Bot' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'What Cursor can reach' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Back' }).click()

  await page.getByRole('link', { name: 'Claude Code Food: on' }).click()
  await expect(page).toHaveURL(`${SEPARATE_APP_URL}/claude-code`)
  await expect(page.getByRole('heading', { level: 1, name: 'Claude Code' })).toBeVisible()
  await expect(
    page.getByRole('list', { name: 'What Claude Code can reach' }).getByRole('listitem'),
  ).toContainText(['Sees your food. Shows you each change in the chat first.'])
  await page.goto(`${SEPARATE_APP_URL}/claude`)
  await page.getByRole('button', { name: 'Disconnect' }).click()
  await expect(page.getByRole('button', { name: 'Disconnect' })).toHaveCount(0)
  await page.goto(`${SEPARATE_APP_URL}/settings`)
  await expect(page.getByRole('link', { name: 'Claude Not connected' })).toBeVisible()
  await expect(
    page.getByRole('link', { name: 'Grok Bot Cursor · Food, water, weight, goals: on' }),
  ).toBeVisible()
})
