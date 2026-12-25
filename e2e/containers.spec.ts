import { randomUUID } from 'node:crypto'
import type { Locator, Page } from '@playwright/test'
import { expect, homeTitle, routePosts, test, useSharedSession } from './auth'
import { installClock } from './clock'
import type { Container } from './container.model'
import { Problem } from './problem.model'
import type { RequestHeaders } from './request-headers.model'
import {
  BOTTLE,
  GLASS,
  addContainer,
  clearContainers,
  composer,
  container,
  containerDialog,
  containers,
  fillContainer,
  haveContainers,
  openContainers,
  openWater,
  pageTitle,
  typeWater,
} from './water'
import { WaterEntry } from './water-entry.model'

const TIME_ZONE = 'America/Chicago'
const SPRING_FORWARD = '2026-03-08'
const SPRING_NOON = '2026-03-08T17:00:00.000Z'
const HOUR_MS = 60 * 60 * 1000
const FAILED_MESSAGE = 'Something went wrong. Please try again later.'
const AMOUNT_MESSAGE = 'Enter 0.1 to 128 fl oz with up to one decimal place.'
const FLASK: Container = { name: 'Big bottle', shape: 'Flask', size: '32' }

test.use({ timezoneId: TIME_ZONE })

const newRequest = (): RequestHeaders => ({ 'Idempotency-Key': randomUUID() })

const today = (): Temporal.PlainDate => Temporal.Now.plainDateISO(TIME_ZONE)

const hourOfToday = (hour: number): number =>
  today().toZonedDateTime({ timeZone: TIME_ZONE, plainTime: { hour } }).epochMilliseconds

const logAt = async (page: Page, amount: number, hour: number): Promise<WaterEntry> => {
  const answer = await page.request.post('/api/water-entries', {
    data: {
      amount,
      tap: {
        at: new Date(hourOfToday(hour)).toISOString(),
        date: today().toString(),
        timeZone: TIME_ZONE,
      },
    },
    headers: newRequest(),
  })
  expect(answer.status()).toBe(201)
  return WaterEntry.parse(await answer.json())
}

const button = (scope: Page | Locator, name: string): Locator =>
  scope.getByRole('button', { name, exact: true })

const field = (scope: Page | Locator, name: string): Locator =>
  scope.getByRole('textbox', { name, exact: true })

const total = (page: Page, amount: string): Locator =>
  page.getByText(`${amount} of 64 fl oz`, { exact: true })

const rows = (page: Page): Locator =>
  page.getByRole('list', { name: 'Water you drank' }).getByRole('listitem')

const suggestions = (page: Page): Locator =>
  page.getByRole('list', { name: 'Suggestions' }).getByRole('button')

const editDialog = async (page: Page, title: string): Promise<Locator> => {
  await rows(page).filter({ hasText: title }).getByRole('button', { name: /^Edit/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Edit water' })
  await expect(dialog).toBeVisible()
  return dialog
}

let lastCleared = 0

const clearEntries = async (page: Page): Promise<void> => {
  const { id: last } = await logAt(page, 8, 1)
  for (let id = lastCleared + 1; id <= last; id++) {
    const answer = await page.request.delete(`/api/water-entries/${id}`, { headers: newRequest() })
    expect([204, 404]).toContain(answer.status())
  }
  lastCleared = last
}

test.describe('water containers', () => {
  test.beforeEach(async ({ page }) => {
    await useSharedSession(page)
    await clearEntries(page)
  })

  test.describe('the list of containers', () => {
    test.beforeEach(async ({ page }) => {
      await clearContainers(page)
    })

    test('starts empty and asks for the first one', async ({ page }) => {
      await expect(containers(page)).toHaveCount(0)

      await openWater(page)

      await expect(page.getByText('Add the bottle you use most')).toBeVisible()
      await page.getByRole('link', { name: 'Edit containers' }).click()
      await expect(pageTitle(page, 'My containers')).toBeVisible()
      await page.getByRole('link', { name: 'Back' }).click()
      await expect(pageTitle(page, 'Water')).toBeVisible()
    })

    test('adds a container of each shape and keeps them after a reload', async ({ page }) => {
      const each: Container[] = [
        GLASS,
        BOTTLE,
        FLASK,
        { name: 'Coffee mug', shape: 'Mug', size: '12' },
        { name: 'Gallon', shape: 'Jug', size: '128' },
      ]
      for (const one of each) await addContainer(page, one)

      for (const reload of [false, true]) {
        if (reload) await page.reload()
        await expect(containers(page)).toContainText(each.map(({ name }) => name))
        await expect(containers(page)).toContainText(each.map(({ size }) => `${size} fl oz`))
      }
    })

    for (const { problem, name, size, message } of [
      { problem: 'no name', name: ' ', size: '8', message: 'Enter a name.' },
      { problem: 'no size', name: 'Glass', size: '', message: AMOUNT_MESSAGE },
      { problem: 'too much water', name: 'Glass', size: '128.1', message: AMOUNT_MESSAGE },
      { problem: 'two decimals', name: 'Glass', size: '8.25', message: AMOUNT_MESSAGE },
    ]) {
      test(`rejects a container with ${problem}`, async ({ page }) => {
        await button(page, 'Add container').click()
        const dialog = containerDialog(page, 'New container')
        await fillContainer(dialog, { ...GLASS, name, size })

        await button(dialog, 'Save').click()

        await expect(dialog.getByText(message)).toBeVisible()
        await button(dialog, 'Cancel').click()
        await page.reload()
        await expect(containers(page)).toHaveCount(0)
      })
    }

    test('refuses two containers with the same name', async ({ page }) => {
      await addContainer(page, GLASS)
      await addContainer(page, BOTTLE)
      const other = await page.context().newPage()
      await openContainers(other)
      await button(other, 'Add container').click()
      const dialog = containerDialog(other, 'New container')
      await fillContainer(dialog, { ...FLASK, name: 'gLASS' })

      await button(dialog, 'Save').click()

      await expect(dialog.getByRole('alert')).toHaveText(
        'You already have a container named gLASS.',
      )
      await field(dialog, 'Name').fill('Flask')
      await button(dialog, 'Save').click()
      await expect(dialog).toHaveCount(0)
      await expect(containers(other)).toContainText(['Glass', 'Bottle', 'Flask'])
    })

    test('puts first the one that shows on the day page', async ({ page }) => {
      for (const one of [GLASS, BOTTLE, FLASK]) await addContainer(page, one)
      await expect(button(page, 'Move Glass up')).toBeDisabled()
      await expect(button(page, 'Move Big bottle down')).toBeDisabled()

      await button(page, 'Move Big bottle up').click()
      await expect(containers(page)).toContainText(['Glass', 'Big bottle', 'Bottle'])
      await button(page, 'Move Glass down').click()

      for (const reload of [false, true]) {
        if (reload) await page.reload()
        await expect(containers(page)).toContainText(['Big bottle', 'Glass', 'Bottle'])
      }
      await page.goto('/')
      await expect(container(page, 'Big bottle')).toBeVisible()
      await expect(container(page, 'Glass')).toHaveCount(0)
    })

    test('adds one after deleting another', async ({ page }) => {
      for (const one of [GLASS, BOTTLE]) await addContainer(page, one)
      await button(page, 'Edit Glass').click()
      await button(page, 'Delete container').click()
      await expect(containers(page)).toHaveCount(1)

      await addContainer(page, FLASK)

      await expect(containers(page)).toContainText(['Bottle', 'Big bottle'])
    })

    for (const change of ['changing', 'deleting']) {
      test(`${change} one does not change the water already logged`, async ({ page }) => {
        await addContainer(page, GLASS)
        await openWater(page)
        await container(page, 'Glass').click()
        await expect(rows(page).getByRole('button', { name: /^Edit/ })).toHaveCount(1)
        await openContainers(page)
        await button(page, 'Edit Glass').click()
        const dialog = containerDialog(page, 'Edit container')
        await expect(field(dialog, 'Name')).toHaveValue('Glass')
        await expect(field(dialog, 'Size (fl oz)')).toHaveValue('8')

        if (change === 'changing') {
          await fillContainer(dialog, { ...FLASK, name: 'Thermos' })
          await button(dialog, 'Save').click()
          await expect(containers(page)).toContainText(['Thermos'])
          await expect(containers(page)).toContainText(['32 fl oz'])
        } else {
          await button(dialog, 'Delete container').click()
          await expect(containers(page)).toHaveCount(0)
        }

        await openWater(page)
        await expect(total(page, '8')).toBeVisible()
        await expect(rows(page)).toContainText(['Glass'])
        await expect(rows(page)).toContainText(['8 fl oz'])
      })
    }

    for (const lost of ['request', 'answer']) {
      test(`saves a container once when its ${lost} is lost and the connection returns`, async ({
        page,
      }) => {
        const { promise: lostOnce, resolve: loseOnce } = Promise.withResolvers<void>()
        const failing = await routePosts(page, async (route) => {
          if (lost === 'answer') await route.fetch()
          await route.abort()
          loseOnce()
        })
        await button(page, 'Add container').click()
        const dialog = containerDialog(page, 'New container')
        await fillContainer(dialog, GLASS)
        await button(dialog, 'Save').click()
        await lostOnce
        await expect(button(dialog, 'Save')).toBeDisabled()

        await failing.dispose()

        await expect(dialog).toHaveCount(0, { timeout: 15_000 })
        for (const reload of [false, true]) {
          if (reload) await page.reload()
          await expect(containers(page)).toHaveCount(1)
          await expect(containers(page)).toContainText(['Glass'])
        }
      })
    }

    test('says when a container could not be saved, and saves it on another try', async ({
      page,
    }) => {
      const failing = await routePosts(page, (route) => route.fulfill({ status: 500 }))
      await button(page, 'Add container').click()
      const dialog = containerDialog(page, 'New container')
      await fillContainer(dialog, GLASS)
      await button(dialog, 'Save').click()
      await expect(dialog.getByRole('alert')).toHaveText(FAILED_MESSAGE)
      await failing.dispose()

      await button(dialog, 'Save').click()

      await expect(dialog).toHaveCount(0)
      await expect(containers(page)).toContainText(['Glass'])
    })

    test('says when the order could not be saved', async ({ page }) => {
      for (const one of [GLASS, BOTTLE]) await addContainer(page, one)
      const failing = await routePosts(page, (route) => route.fulfill({ status: 500 }))

      await button(page, 'Move Bottle up').click()

      await expect(page.getByRole('main').getByRole('alert')).toHaveText(FAILED_MESSAGE)
      await expect(containers(page)).toContainText(['Glass', 'Bottle'])
      await failing.dispose()
      await button(page, 'Move Bottle up').click()
      await expect(containers(page)).toContainText(['Bottle', 'Glass'])
      await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0)
    })
  })

  test.describe('water on the day page', () => {
    test.beforeEach(async ({ page }) => {
      await haveContainers(page, [GLASS, BOTTLE])
      await page.goto('/')
      await expect(total(page, '0')).toBeVisible()
    })

    test('logs the first container with one tap', async ({ page }) => {
      await container(page, 'Glass').click()

      for (const reload of [false, true]) {
        if (reload) await page.reload()
        await expect(total(page, '8')).toBeVisible()
      }
      await page.getByRole('link', { name: /^Water, 8 of 64 fl oz/ }).click()
      await expect(pageTitle(page, 'Water')).toBeVisible()
      await expect(rows(page)).toContainText(['Glass'])
      await page.getByRole('link', { name: 'Back' }).click()
      await expect(homeTitle(page)).toBeVisible()
    })

    test('says that a tap was not saved, and Retry saves it', async ({ page }) => {
      const failing = await routePosts(page, (route) => route.abort())
      await container(page, 'Glass').click()
      const message = page.getByRole('list', { name: 'Messages' }).getByRole('listitem')
      await expect(message).toContainText(['8 fl oz of water was not saved'])
      await expect(total(page, '0')).toBeVisible()
      await failing.dispose()

      await button(page, 'Retry').click()

      await expect(message).toHaveCount(0)
      for (const reload of [false, true]) {
        if (reload) await page.reload()
        await expect(total(page, '8')).toBeVisible()
      }
    })

    test('keeps a tap that is still being saved when another page opens', async ({ page }) => {
      const failing = await routePosts(page, () => new Promise(() => undefined))
      await container(page, 'Glass').click()
      await expect(total(page, '8')).toBeVisible()
      await failing.dispose()

      await page.getByRole('link', { name: /^Water, 8 of 64 fl oz/ }).click()

      for (const reload of [false, true]) {
        if (reload) await page.reload()
        await expect(total(page, '8')).toBeVisible()
        await expect(rows(page)).toHaveCount(1)
        await expect(rows(page).getByRole('button', { name: /^Edit/ })).toHaveCount(1)
      }
    })

    test('offers the container of the size that was typed, or found by its name', async ({
      page,
    }) => {
      for (const [text, name] of [
        ['16 oz', 'Bottle'],
        ['gla', 'Glass'],
      ] as const) {
        await composer(page).fill(text)
        await expect(suggestions(page).first()).toContainText(name)
        await expect(suggestions(page).first()).toContainText('Water')
        await suggestions(page).first().click()
      }

      await expect(total(page, '24')).toBeVisible()
      await openWater(page)
      await expect(rows(page)).toContainText(['Glass', 'Bottle'])
    })

    test('logs an amount that no container has', async ({ page }) => {
      await composer(page).fill('12.5 oz')
      await expect(suggestions(page)).toHaveText([/12\.5 fl oz of water/])

      await typeWater(page, '12.5 oz')

      await expect(total(page, '12.5')).toBeVisible()
      await openWater(page)
      await expect(rows(page)).toContainText(['Water'])
    })
  })

  test.describe('changing what was drunk', () => {
    test.beforeEach(async ({ page }) => {
      await haveContainers(page, [GLASS, BOTTLE])
      await logAt(page, 12, 8)
      await logAt(page, 20, 9)
      await installClock(page, hourOfToday(12))
      await openWater(page)
      await expect(rows(page)).toContainText(['20 fl oz · 9:00 AM', '12 fl oz · 8:00 AM'])
    })

    test('changes the time and sorts by it', async ({ page }) => {
      const dialog = await editDialog(page, '12 fl oz')
      await expect(dialog.getByLabel('Time')).toHaveValue('08:00')
      await dialog.getByLabel('Time').fill('10:30')

      await button(dialog, 'Save').click()

      await expect(dialog).toHaveCount(0)
      for (const reload of [false, true]) {
        if (reload) await page.reload()
        await expect(rows(page)).toContainText(['12 fl oz · 10:30 AM', '20 fl oz · 9:00 AM'])
        await expect(total(page, '32')).toBeVisible()
      }
    })

    for (const { time, message } of [
      { time: '12:01', message: 'That time is still to come.' },
      { time: '', message: 'Enter a time.' },
    ]) {
      test(`rejects the time "${time}"`, async ({ page }) => {
        const dialog = await editDialog(page, '12 fl oz')
        await dialog.getByLabel('Time').fill(time)

        await button(dialog, 'Save').click()

        await expect(dialog.getByText(message)).toBeVisible()
        await button(dialog, 'Cancel').click()
        await expect(rows(page)).toContainText(['20 fl oz · 9:00 AM', '12 fl oz · 8:00 AM'])
      })
    }

    test('chooses the container, and how much of it', async ({ page }) => {
      const dialog = await editDialog(page, '12 fl oz')
      await dialog.getByRole('radio', { name: 'Bottle' }).check()
      await expect(field(dialog, 'Amount (fl oz)')).toHaveValue('16')
      await expect(dialog.getByRole('radio', { name: 'All of it' })).toBeChecked()
      await dialog.getByRole('radio', { name: 'A quarter' }).check()
      await expect(field(dialog, 'Amount (fl oz)')).toHaveValue('4')
      await dialog.getByRole('radio', { name: 'Half' }).check()

      await button(dialog, 'Save').click()

      await expect(dialog).toHaveCount(0)
      for (const reload of [false, true]) {
        if (reload) await page.reload()
        await expect(rows(page)).toContainText(['Water', 'Bottle'])
        await expect(rows(page)).toContainText(['20 fl oz · 9:00 AM', '8 fl oz · 8:00 AM'])
      }
      await expect((await editDialog(page, 'Bottle')).getByLabel('Bottle')).toBeChecked()
    })

    test('saves what the dialog shows when the user goes back after a lost answer', async ({
      page,
    }) => {
      const dialog = await editDialog(page, '12 fl oz')
      await dialog.getByRole('radio', { name: 'Glass' }).check()
      await button(dialog, 'Save').click()
      await expect(dialog).toHaveCount(0)
      await editDialog(page, 'Glass')
      const failing = await page.route('**/api/water-entries/*', async (route) => {
        await route.fetch()
        await route.abort()
      })
      await dialog.getByRole('radio', { name: 'Bottle' }).check()
      await dialog.getByLabel('Time').fill('10:30')
      await button(dialog, 'Save').click()
      await expect(dialog.getByRole('alert')).toHaveText(FAILED_MESSAGE)
      await failing.dispose()
      await dialog.getByRole('radio', { name: 'Glass' }).check()
      await dialog.getByLabel('Time').fill('08:00')

      await button(dialog, 'Save').click()

      await expect(dialog).toHaveCount(0)
      for (const reload of [false, true]) {
        if (reload) await page.reload()
        await expect(rows(page)).toContainText(['20 fl oz · 9:00 AM', '8 fl oz · 8:00 AM'])
        await expect(rows(page)).toContainText(['Water', 'Glass'])
      }
    })

    test('offers only containers it can save after a lost answer', async ({ page }) => {
      const dialog = await editDialog(page, '12 fl oz')
      await dialog.getByRole('radio', { name: 'Glass' }).check()
      await button(dialog, 'Save').click()
      await expect(dialog).toHaveCount(0)
      await haveContainers(page, [BOTTLE])
      await openWater(page)
      await editDialog(page, 'Glass')
      await expect(dialog.getByRole('radio', { name: 'Glass' })).toBeChecked()
      const failing = await page.route('**/api/water-entries/*', async (route) => {
        await route.fetch()
        await route.abort()
      })
      await dialog.getByRole('radio', { name: 'Bottle' }).check()
      await button(dialog, 'Save').click()
      await expect(dialog.getByRole('alert')).toHaveText(FAILED_MESSAGE)
      await failing.dispose()

      await expect(dialog.getByRole('radio', { name: 'Glass' })).toHaveCount(0)

      await button(dialog, 'Save').click()
      await expect(dialog).toHaveCount(0)
      await expect(rows(page)).toContainText(['20 fl oz · 9:00 AM', '16 fl oz · 8:00 AM'])
      await expect(rows(page)).toContainText(['Water', 'Bottle'])
    })

    test('shows the last four until the user asks for all', async ({ page }) => {
      for (const hour of [3, 4, 5]) await logAt(page, 1, hour)
      await page.reload()
      await expect(rows(page)).toHaveCount(4)

      await button(page, 'Show all 5').click()

      await expect(rows(page)).toHaveCount(5)
      await button(page, 'Show fewer').click()
      await expect(rows(page)).toHaveCount(4)
    })
  })

  test('rejects a time that the clocks skipped that day', async ({ page }) => {
    const answer = await page.request.post('/api/water-entries', {
      data: {
        amount: 8,
        tap: { at: SPRING_NOON, date: SPRING_FORWARD, timeZone: TIME_ZONE },
      },
      headers: newRequest(),
    })
    expect(answer.status()).toBe(201)
    await installClock(page, new Date(SPRING_NOON).getTime())
    await openWater(page)
    const dialog = await editDialog(page, '8 fl oz')
    await dialog.getByLabel('Time').fill('02:30')

    await button(dialog, 'Save').click()

    await expect(dialog.getByText('The clocks skipped that time that day.')).toBeVisible()
    await dialog.getByLabel('Time').fill('03:30')
    await button(dialog, 'Save').click()
    await expect(dialog).toHaveCount(0)
    await expect(rows(page)).toContainText(['8 fl oz · 3:30 AM'])
  })

  test.describe('water entries API', () => {
    test('logs what it was drunk from', async ({ page }) => {
      await haveContainers(page, [GLASS, BOTTLE])
      await openWater(page)
      const answered = page.waitForResponse('**/api/water-entries')

      await container(page, 'Bottle').click()

      const { amount, container: used } = WaterEntry.parse(await (await answered).json())
      expect(amount).toBe(16)
      expect(used).toEqual({ name: 'Bottle', shape: 'bottle' })
    })

    test('keeps the water when its container was deleted meanwhile', async ({ page }) => {
      const answer = await page.request.post('/api/water-entries', {
        data: { amount: 8, containerId: randomUUID() },
        headers: newRequest(),
      })

      expect(answer.status()).toBe(201)
      expect(WaterEntry.parse(await answer.json())).toMatchObject({ amount: 8, container: null })
    })

    test('changes only what it is sent', async ({ page }) => {
      const { id, loggedAt } = await logAt(page, 8, 8)
      const later = new Date(hourOfToday(9)).toISOString()

      for (const [data, saved] of [
        [{ amount: 12 }, { amount: 12, loggedAt }],
        [{ loggedAt: later }, { amount: 12, loggedAt: later }],
      ] as const) {
        const answer = await page.request.patch(`/api/water-entries/${id}`, {
          data,
          headers: newRequest(),
        })
        expect(answer.status()).toBe(200)
        expect(WaterEntry.parse(await answer.json())).toEqual({ id, container: null, ...saved })
      }
    })

    for (const { problem, data, status, code } of [
      { problem: 'nothing to change', data: {}, status: 400, code: 'invalid_input' },
      {
        problem: 'a time two days ahead',
        data: { loggedAt: new Date(Date.now() + 48 * HOUR_MS).toISOString() },
        status: 400,
        code: 'invalid_input',
      },
      {
        problem: 'a container that does not exist',
        data: { containerId: randomUUID() },
        status: 404,
        code: 'not_found',
      },
    ]) {
      test(`answers ${status} to an edit with ${problem}`, async ({ page }) => {
        const { id } = await logAt(page, 8, 8)

        const answer = await page.request.patch(`/api/water-entries/${id}`, {
          data,
          headers: newRequest(),
        })

        expect(answer.status()).toBe(status)
        expect(Problem.parse(await answer.json())).toMatchObject({ status, code })
        await openWater(page)
        await expect(rows(page)).toContainText(['8 fl oz · 8:00 AM'])
      })
    }
  })
})

test.describe('without a session', () => {
  for (const path of ['/water', '/containers']) {
    test(`sends ${path} to the login page`, async ({ page }) => {
      await page.goto(path)

      await expect(page).toHaveURL('/login')
    })
  }
})
