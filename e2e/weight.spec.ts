import type { Locator, Page } from '@playwright/test'
import { expect, routePosts, test, useSharedSession } from './auth'
import { openDeviceOnAnotherDay } from './clock'
import { composer, pageTitle } from './water'

const FAILED_MESSAGE = 'Something went wrong. Please try again later.'
const RANGE_MESSAGE = 'Enter a weight from 50 to 999 lb.'
const DAY_MS = 24 * 60 * 60 * 1000
const TOO_HIGH = 'Your goal must be below your starting weight.'
const TIME_ZONE = 'America/Chicago'

test.use({ timezoneId: TIME_ZONE })

const openWeight = async (page: Page): Promise<void> => {
  await page.goto('/weight')
  await expect(pageTitle(page, 'Weight')).toBeVisible()
}

const button = (page: Page, name: string): Locator =>
  page.getByRole('button', { name, exact: true })

const field = (page: Page, name: string): Locator =>
  page.getByRole('textbox', { name, exact: true })

const ruler = (page: Page): Locator => page.getByRole('slider', { name: 'Today’s weight' })

const weigh = async (page: Page, weight: number): Promise<void> => {
  await composer(page).fill(`${weight} lb`)
  await composer(page).press('Enter')
  await expect(page.getByText(`Saved ${weight} lb as today’s weight`)).toBeVisible()
}

const setGoal = async (page: Page, start: string, goal: string): Promise<void> => {
  await field(page, 'Starting weight (lb)').fill(start)
  await field(page, 'Goal weight (lb)').fill(goal)
  await button(page, 'Save start and goal').click()
}

test.describe('weight', () => {
  test.beforeEach(async ({ page }) => {
    await useSharedSession(page)
    await weigh(page, 180)
  })

  test('saves the weight chosen on the ruler, once a day', async ({ page }) => {
    await openWeight(page)
    await expect(ruler(page)).toHaveAttribute('aria-valuenow', '180')
    await expect(button(page, 'Saved today')).toBeDisabled()
    await ruler(page).press('PageDown')
    await ruler(page).press('ArrowLeft')
    await ruler(page).press('ArrowLeft')
    await expect(ruler(page)).toHaveAttribute('aria-valuenow', '178.8')

    await button(page, 'Save 178.8 lb').click()

    for (const reload of [false, true]) {
      if (reload) await page.reload()
      await expect(button(page, 'Saved today')).toBeDisabled()
      await expect(ruler(page)).toHaveAttribute('aria-valuenow', '178.8')
    }
    await page.goto('/settings')
    await expect(page.getByRole('link', { name: 'Weight 178.8 lb' })).toBeVisible()
  })

  test('shows the way from the first weigh-in to the goal', async ({ page }) => {
    const device = await openDeviceOnAnotherDay(page, -1, TIME_ZONE)
    await weigh(device, 180)
    await device.context().close()
    await openWeight(page)
    await setGoal(page, '180', '170')
    const path = page.getByRole('region', { name: 'The way down' })
    await expect(path).toContainText('Lost0 lb')
    await page.goto('/')
    await weigh(page, 176)

    await openWeight(page)

    await expect(path).toContainText('Lost4 lb')
    await expect(path).toContainText('To go6 lb')
    await expect(path).toContainText('Done40%')
    await expect(field(page, 'Starting weight (lb)')).toHaveValue('180')
  })

  test('saves a weight in the new day when the page stays open past midnight', async ({ page }) => {
    const night = await openDeviceOnAnotherDay(page, -1, TIME_ZONE)
    await weigh(night, 180)
    await openWeight(night)
    await night.clock.fastForward(DAY_MS)
    const today = Temporal.Now.plainDateISO(TIME_ZONE).toString()
    await expect(night.locator(`time[datetime="${today}"]`)).toBeVisible()
    await ruler(night).press('ArrowLeft')

    await button(night, 'Save 179.9 lb').click()

    await expect(button(night, 'Saved today')).toBeDisabled()
    await night.context().close()
    await openWeight(page)
    await expect(ruler(page)).toHaveAttribute('aria-valuenow', '179.9')
    await expect(field(page, 'Starting weight (lb)')).toHaveValue('180')
  })

  for (const { problem, start, goal, message } of [
    { problem: 'a goal above the start', start: '180', goal: '181', message: TOO_HIGH },
    { problem: 'a goal equal to the start', start: '180', goal: '180', message: TOO_HIGH },
    { problem: 'too little weight', start: '180', goal: '49.9', message: RANGE_MESSAGE },
    { problem: 'too much weight', start: '999.1', goal: '170', message: RANGE_MESSAGE },
    { problem: 'words', start: '180', goal: 'less', message: RANGE_MESSAGE },
  ]) {
    test(`rejects ${problem}`, async ({ page }) => {
      await openWeight(page)

      await setGoal(page, start, goal)

      await expect(page.getByText(message)).toBeVisible()
      await page.reload()
      await expect(field(page, 'Starting weight (lb)')).toHaveValue('180')
    })
  }

  test('says when the weight could not be saved, and saves it on another try', async ({ page }) => {
    await openWeight(page)
    await ruler(page).press('ArrowRight')
    const failing = await routePosts(page, (route) => route.fulfill({ status: 500 }))
    await button(page, 'Save 180.1 lb').click()
    await expect(page.getByRole('main').getByRole('alert')).toHaveText(FAILED_MESSAGE)
    await failing.dispose()

    await button(page, 'Save 180.1 lb').click()

    await expect(button(page, 'Saved today')).toBeDisabled()
  })

  test('offers to retry a weight typed on the day page', async ({ page }) => {
    const failing = await routePosts(page, (route) => route.fulfill({ status: 500 }))
    await composer(page).fill('177,6')
    await page.getByRole('list', { name: 'Suggestions' }).getByText('177.6 lb').click()
    await expect(page.getByText('177.6 lb was not saved')).toBeVisible()
    await failing.dispose()

    await button(page, 'Retry').click()

    await expect(page.getByText('Saved 177.6 lb as today’s weight')).toBeVisible()
    await openWeight(page)
    await expect(ruler(page)).toHaveAttribute('aria-valuenow', '177.6')
  })

  test('saves a typed weight when the page closed before the request arrived', async ({ page }) => {
    const stuck = await routePosts(page, () => new Promise(() => undefined))
    await composer(page).fill('178.2')
    await page.getByRole('list', { name: 'Suggestions' }).getByText('178.2 lb').click()
    await expect(page.getByText('Saving 178.2 lb as today’s weight')).toBeVisible()

    await page.reload()
    await stuck.dispose()

    await expect(page.getByText('Saved 178.2 lb as today’s weight')).toBeVisible()
    await openWeight(page)
    await expect(ruler(page)).toHaveAttribute('aria-valuenow', '178.2')
  })
})
