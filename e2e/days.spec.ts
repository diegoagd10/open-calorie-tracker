import type { Locator, Page } from '@playwright/test'
import { expect, test, useSharedSession } from './auth'
import { DAY_MS, TIME_ZONE, openDeviceOnAnotherDay } from './clock'
import { clearMeals, logFood, meals } from './meals'
import { composer, pageTitle, typeWater } from './water'

test.use({ timezoneId: TIME_ZONE })

const daysAgo = (days: number): Temporal.PlainDate =>
  Temporal.Now.plainDateISO(TIME_ZONE).subtract({ days })

const pathOf = (day: Temporal.PlainDate): string => `/?day=${day.toString()}`

const shownDay = (page: Page, day: Temporal.PlainDate): Locator =>
  page.getByRole('navigation', { name: 'Days' }).locator(`time[datetime="${day.toString()}"]`)

const calendar = (page: Page): Locator => page.getByRole('region', { name: 'Choose a day' })

const nameOf = (day: Temporal.PlainDate): string =>
  day.toLocaleString('en-US', { month: 'long', day: 'numeric' })

const openCalendar = async (page: Page): Promise<void> => {
  await page.getByRole('link', { name: /^Choose a day/ }).click()
  await expect(calendar(page)).toBeVisible()
}

const water = (page: Page): Locator => page.getByRole('link', { name: /^Water, / })

test.describe('other days', () => {
  test.beforeEach(async ({ page }) => {
    await useSharedSession(page)
    await clearMeals(page)
    await clearMeals(page, pathOf(daysAgo(1)))
    await page.goto('/')
  })

  test('opens the day before and comes back to today', async ({ page }) => {
    await logFood(page, 300, { name: 'Rice' })
    await logFood(page, 200, { name: 'Beans', daysAgo: 1 })
    await page.reload()
    await expect(page.getByRole('link', { name: /^Next day/ })).toHaveCount(0)

    await page.getByRole('link', { name: /^Previous day/ }).click()

    await expect(shownDay(page, daysAgo(1))).toBeVisible()
    await expect(meals(page)).toHaveCount(1)
    await expect(meals(page)).toContainText('Beans')
    await page.getByRole('link', { name: /^Next day/ }).click()
    await expect(page).toHaveURL('/')
    await expect(shownDay(page, daysAgo(0))).toBeVisible()
    await expect(meals(page)).toContainText('Rice')
  })

  test('adds food and water to the day on the screen', async ({ page }) => {
    await logFood(page, 300, { name: 'Rice', daysAgo: 1 })
    await page.goto(pathOf(daysAgo(1)))
    const before = await water(page).getAttribute('aria-label')

    await composer(page).fill('Lentils')
    await page.getByText('New food “Lentils”').click()
    await page.getByRole('textbox', { name: 'Calories (kcal)' }).fill('150')
    await page.getByRole('button', { name: 'Add food' }).click()
    await expect(page).toHaveURL(pathOf(daysAgo(1)))
    await expect(meals(page)).toHaveCount(2)
    await expect(meals(page).last()).toContainText('11:59 PM')
    await typeWater(page, '8 oz')
    await expect(water(page)).not.toHaveAttribute('aria-label', before ?? '')
    const after = await water(page).getAttribute('aria-label')

    for (const reload of [false, true]) {
      if (reload) await page.reload()
      await expect(water(page)).toHaveAttribute('aria-label', after ?? '')
      await expect(meals(page)).toHaveCount(2)
    }
    await page.goto('/')
    await expect(page.getByText('No food yet.')).toBeVisible()
  })

  test('saves a typed weight for the day on the screen', async ({ page }) => {
    await page.goto(pathOf(daysAgo(1)))

    await composer(page).fill('181.4')
    await page.getByRole('list', { name: 'Suggestions' }).getByText('181.4 lb').click()

    await expect(page.getByText(/^Saved 181.4 lb for /)).toBeVisible()
  })

  test('keeps the day when it opens its water and its meals', async ({ page }) => {
    await logFood(page, 200, { name: 'Beans', daysAgo: 1 })
    await page.goto(pathOf(daysAgo(1)))

    await water(page).click()
    await expect(pageTitle(page, 'Water')).toBeVisible()
    await expect(page.locator(`time[datetime="${daysAgo(1).toString()}"]`)).toBeVisible()
    await page.getByRole('link', { name: 'Back' }).click()
    await expect(page).toHaveURL(pathOf(daysAgo(1)))
    await meals(page).getByRole('link').click()
    await expect(pageTitle(page, 'Beans')).toBeVisible()
    await page.getByRole('button', { name: 'Delete' }).click()

    await expect(page).toHaveURL(pathOf(daysAgo(1)))
    await expect(page.getByText('Deleted Beans')).toBeVisible()
  })

  test('chooses a day on the calendar, which shows its calories', async ({ page }) => {
    await logFood(page, 200, { name: 'Beans', daysAgo: 1 })
    await page.goto(pathOf(daysAgo(1)))
    await openCalendar(page)
    await expect(calendar(page)).toContainText(
      daysAgo(1).toLocaleString('en-US', { month: 'long', year: 'numeric' }),
    )

    await calendar(page)
      .getByRole('link', { name: `${nameOf(daysAgo(1))}, 200 kcal`, exact: true })
      .click()

    await expect(calendar(page)).toHaveCount(0)
    await expect(shownDay(page, daysAgo(1))).toBeVisible()
  })

  test('offers no day after today, and goes to other months', async ({ page }) => {
    const today = daysAgo(0)
    await openCalendar(page)
    await expect(calendar(page).getByRole('link', { name: /kcal$/ })).toHaveCount(today.day)
    await expect(calendar(page).getByRole('link', { name: 'Next month' })).toHaveCount(0)

    await calendar(page).getByRole('link', { name: 'Previous month' }).click()

    const before = today.subtract({ months: 1 })
    await expect(calendar(page)).toContainText(
      before.toLocaleString('en-US', { month: 'long', year: 'numeric' }),
    )
    const days = calendar(page).getByRole('link', { name: /kcal$/ })
    await expect(days).toHaveCount(before.daysInMonth)
    await days.first().click()
    await expect(shownDay(page, before.with({ day: 1 }))).toBeVisible()
  })

  for (const { asked, day } of [
    { asked: 'a day that has not come', day: daysAgo(-2).toString() },
    { asked: 'something that is not a day', day: 'yesterday' },
  ])
    test(`opens today when the address asks for ${asked}`, async ({ page }) => {
      await page.goto(`/?day=${day}&month=${day}`)

      await expect(shownDay(page, daysAgo(0))).toBeVisible()
      await expect(page.getByRole('link', { name: /^Next day/ })).toHaveCount(0)
    })

  test('stays on the chosen day past midnight, and can go to the new day', async ({ page }) => {
    const night = await openDeviceOnAnotherDay(page, -1, TIME_ZONE)
    await night.goto(pathOf(daysAgo(2)))
    await expect(shownDay(night, daysAgo(2))).toBeVisible()

    await night.clock.fastForward(DAY_MS)

    const next = night.getByRole('link', { name: /^Next day/ })
    await expect(next).toHaveAttribute('href', pathOf(daysAgo(1)))
    await expect(shownDay(night, daysAgo(2))).toBeVisible()
    await next.click()
    await expect(shownDay(night, daysAgo(1))).toBeVisible()
    await next.click()
    await expect(shownDay(night, daysAgo(0))).toBeVisible()
    await night.context().close()
  })

  test('returns to today from the calendar month header in one tap', async ({ page }) => {
    await page.goto(pathOf(daysAgo(1)))
    await openCalendar(page)
    await calendar(page).getByRole('link', { name: 'Previous month' }).click()

    const todayControl = calendar(page).getByRole('link', { name: 'Today', exact: true })
    const nextMonth = calendar(page).getByRole('link', { name: 'Next month' })
    await expect(todayControl).toBeVisible()
    await expect(nextMonth).toBeVisible()
    const todayBox = await todayControl.boundingBox()
    const nextBox = await nextMonth.boundingBox()
    expect(todayBox?.x ?? 0).toBeLessThan(nextBox?.x ?? 0)

    await todayControl.click()

    await expect(page).toHaveURL('/')
    await expect(shownDay(page, daysAgo(0))).toBeVisible()
    await expect(calendar(page)).toHaveCount(0)
  })

  test('hides Today on the calendar when the day on the screen is today', async ({ page }) => {
    await openCalendar(page)

    await expect(calendar(page).getByRole('link', { name: 'Today', exact: true })).toHaveCount(0)

    await calendar(page).getByRole('link', { name: 'Previous month' }).click()
    const todayControl = calendar(page).getByRole('link', { name: 'Today', exact: true })
    await expect(todayControl).toBeVisible()
    await calendar(page).getByRole('link', { name: 'Previous month' }).click()
    await expect(todayControl).toBeVisible()

    await todayControl.click()

    await expect(page).toHaveURL('/')
    await expect(shownDay(page, daysAgo(0))).toBeVisible()
    await expect(calendar(page)).toHaveCount(0)
    await openCalendar(page)
    await expect(calendar(page).getByRole('link', { name: 'Today', exact: true })).toHaveCount(0)
  })
})
