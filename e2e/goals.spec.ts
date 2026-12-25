import type { Locator, Page } from '@playwright/test'
import { expect, logIn, routePosts, test } from './auth'
import { installClock } from './clock'
import { clearMeals, logFood } from './meals'
import { openWater, pageTitle } from './water'

const TIME_ZONE = 'America/Chicago'
const FAILED_MESSAGE = 'Something went wrong. Please try again later.'

test.use({ timezoneId: TIME_ZONE })

const openGoals = async (page: Page): Promise<void> => {
  await page.goto('/goals')
  await expect(pageTitle(page, 'Goals')).toBeVisible()
}

const button = (page: Page, name: string): Locator =>
  page.getByRole('button', { name, exact: true })

const card = (page: Page, name: string): Locator =>
  page.getByRole('listitem', { name: new RegExp(`^${name}, `) })

const pick = async (page: Page, name: string, option: string): Promise<void> => {
  const saved = page.waitForResponse(
    (answer) => answer.request().method() === 'POST' && answer.url().endsWith('/goals'),
  )
  await card(page, name).getByRole('radio', { name: option }).check()
  await saved
}

const day = (page: Page): Locator => page.getByRole('region', { name: 'Calories and nutrients' })

test.describe('daily goals', () => {
  test.beforeEach(async ({ page }) => {
    await logIn(page)
    await clearMeals(page)
  })

  test('changes nothing on the day until a goal is chosen', async ({ page }) => {
    await page.goto('/')
    await expect(day(page)).toContainText('0 kcal')
    await expect(day(page)).not.toContainText('at least')

    await openGoals(page)

    await expect(card(page, 'Calories')).toContainText('not set')
    await expect(card(page, 'Protein')).toContainText('not set')
    await expect(card(page, 'Water')).toContainText('64fl oz')
    await expect(button(page, 'More Protein')).toBeDisabled()
  })

  test('opens from Settings and goes back', async ({ page }) => {
    await page.goto('/settings')
    await page.getByRole('link', { name: /^Goals/ }).click()
    await expect(pageTitle(page, 'Goals')).toBeVisible()

    await page.getByRole('link', { name: 'Back' }).click()

    await expect(pageTitle(page, 'Settings')).toBeVisible()
  })

  test('shows how many calories are left, and how many are over', async ({ page }) => {
    await openGoals(page)
    await pick(page, 'Calories', '1,800')
    await button(page, 'Less Calories').click()
    await expect(card(page, 'Calories')).toContainText('1,750')
    await logFood(page, 1700)

    await page.goto('/')
    await expect(day(page)).toContainText('50kcal left')
    await expect(day(page)).toContainText('1,700 kcal eaten')
    await logFood(page, 1700)
    await page.reload()
    await expect(day(page)).toContainText('1,650kcal over the goal')

    await page.goto('/settings')
    await expect(page.getByRole('link', { name: 'Goals 1,750 kcal' })).toBeVisible()
  })

  test('aims for at least, stays under at most, or stops counting', async ({ page }) => {
    await openGoals(page)
    await pick(page, 'Protein', 'At least')
    await pick(page, 'Sugar', 'At most')
    await pick(page, 'Sodium', 'Don’t track')
    await expect(card(page, 'Sodium')).toContainText('Offnot counted')
    await expect(button(page, 'Less Sodium')).toBeDisabled()
    await logFood(page, 100, { protein: 20, sugar: 60 })

    await page.goto('/')

    await expect(day(page)).toContainText('at least 50')
    await expect(day(page)).toContainText('at most 50')
    await expect(day(page)).not.toContainText('Sodium')
    await openGoals(page)
    await pick(page, 'Sodium', 'At most')
    await page.goto('/')
    await expect(day(page)).toContainText('at most 2,300')
  })

  test('counts every quick tap', async ({ page }) => {
    await openGoals(page)
    await pick(page, 'Fat', 'At most')
    const before = Number((await card(page, 'Fat').innerText()).match(/\d+/)?.[0])

    for (let tap = 0; tap < 4; tap++) await button(page, 'More Fat').click()

    await expect(card(page, 'Fat')).toContainText(`${before + 20}`)
    await page.waitForLoadState('networkidle')
    await page.reload()
    await expect(card(page, 'Fat')).toContainText(`${before + 20}`)
  })

  test('moves the water goal of the day', async ({ page }) => {
    await openGoals(page)
    await pick(page, 'Water', '80')

    await openWater(page)

    await expect(page.getByText(/of 80 fl oz/)).toBeVisible()
    await openGoals(page)
    await pick(page, 'Water', '64')
  })

  test('keeps the goal that an earlier day had', async ({ page }) => {
    await openGoals(page)
    await pick(page, 'Calories', '2,200')
    const tomorrow = Date.now() + 24 * 60 * 60 * 1000
    const other = await page.context().newPage()
    await installClock(other, tomorrow)
    await other.goto('/goals')
    await expect(card(other, 'Calories')).toContainText('2,200')

    await pick(other, 'Calories', '1,800')

    await expect(card(other, 'Calories')).toContainText('1,800')
    await other.close()
    const today = await page.context().newPage()
    await today.goto('/goals')
    await expect(card(today, 'Calories')).toContainText('2,200')
  })

  test('says when a goal was not saved and shows the one that counts', async ({ page }) => {
    await openGoals(page)
    await pick(page, 'Calories', '2,000')
    const failing = await routePosts(page, (route) => route.fulfill({ status: 500 }))

    await card(page, 'Calories').getByRole('radio', { name: '2,200' }).check()

    await expect(card(page, 'Calories').getByRole('alert')).toHaveText(FAILED_MESSAGE)
    await expect(card(page, 'Calories')).toContainText('2,000kcal')
    await failing.dispose()
    await pick(page, 'Calories', '2,200')
    await expect(card(page, 'Calories').getByRole('alert')).toHaveCount(0)
  })
})
