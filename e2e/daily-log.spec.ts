import { randomUUID } from 'node:crypto'
import type { Disposable, Locator, Page, Route } from '@playwright/test'
import {
  REQUEST_FAILURES,
  expect,
  header,
  holdPosts,
  homeTitle,
  logIn,
  logOutButton,
  openSettings,
  postsFrom,
  test,
} from './auth'
import { WaterEntries } from './water-entries.model'
import { WaterEntry } from './water-entry.model'

const TIME_ZONE = 'America/Chicago'
const DAY_MS = 24 * 60 * 60 * 1000
const FAILED_MESSAGE = 'Something went wrong. Please try again later.'
const AMOUNT_MESSAGE = 'Enter 0.1 to 128 fl oz with up to one decimal place.'
const NO_ENTRIES = 'No entries today'

test.use({ timezoneId: TIME_ZONE })

const dateIn = (timeZone: string, instant: number): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone }).format(instant)

const longDate = (instant: number): string =>
  new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeZone: TIME_ZONE }).format(instant)

const timeOfDay = (instant: number): string =>
  new Intl.DateTimeFormat('en-US', { timeStyle: 'short', timeZone: TIME_ZONE }).format(instant)

const entriesOn = async (page: Page, date: string, timeZone: string): Promise<WaterEntry[]> => {
  const answer = await page.request.get('/api/water-entries', { params: { date, timeZone } })
  expect(answer.status()).toBe(200)
  return WaterEntries.parse(await answer.json()).entries
}

const entriesToday = (page: Page): Promise<WaterEntry[]> =>
  entriesOn(page, dateIn(TIME_ZONE, Date.now()), TIME_ZONE)

const createEntry = async (page: Page, amount: number): Promise<WaterEntry> => {
  const answer = await page.request.post('/api/water-entries', {
    data: { amount, requestId: randomUUID() },
  })
  expect(answer.status()).toBe(201)
  return WaterEntry.parse(await answer.json())
}

const routeWater = (
  page: Page,
  method: string,
  handle: (route: Route) => Promise<void>,
): Promise<Disposable> =>
  page.route('**/api/water-entries**', (route) =>
    route.request().method() === method ? handle(route) : route.fallback(),
  )

const rows = (page: Page): Locator =>
  page.getByRole('list', { name: 'Entries' }).getByRole('listitem')

const total = (page: Page, amount: string): Locator =>
  page.getByText(`${amount} / 64 fl oz`, { exact: true })

const button = (scope: Page | Locator, name: string): Locator =>
  scope.getByRole('button', { name, exact: true })

const amountField = (dialog: Locator): Locator =>
  dialog.getByRole('textbox', { name: 'Amount (fl oz)' })

const openAdd = async (page: Page): Promise<Locator> => {
  await button(page, 'Add water').click()
  const dialog = page.getByRole('dialog', { name: 'Add water' })
  await expect(dialog).toBeVisible()
  return dialog
}

const openEdit = async (page: Page, amount: string): Promise<Locator> => {
  await rows(page)
    .getByRole('button', { name: `Water, ${amount} fl oz` })
    .click()
  const dialog = page.getByRole('dialog', { name: 'Edit water' })
  await expect(dialog).toBeVisible()
  return dialog
}

const openDelete = async (page: Page, amount: string): Promise<Locator> => {
  await button(await openEdit(page, amount), 'Delete').click()
  const dialog = page.getByRole('alertdialog', { name: 'Delete this entry?' })
  await expect(dialog).toBeVisible()
  return dialog
}

test.describe('daily log', () => {
  test.beforeEach(async ({ page }) => {
    await logIn(page)
    for (const { id } of await entriesToday(page)) {
      expect((await page.request.delete(`/api/water-entries/${id}`)).status()).toBe(204)
    }
    await page.reload()
    await expect(total(page, '0')).toBeVisible()
  })

  test('has a bar with the logo and a Settings link, and no Log out', async ({ page }) => {
    const bar = header(page)

    await expect(bar.logo).toBeVisible()
    await expect(bar.settings).toBeVisible()
    await expect(logOutButton(page)).toHaveCount(0)
  })

  test('opens Settings from the bar', async ({ page }) => {
    await openSettings(page)

    await expect(homeTitle(page)).toHaveCount(0)
  })

  test('starts the day with the date, no water and no entries', async ({ page }) => {
    await expect(page.getByText(longDate(Date.now()))).toBeVisible()
    await expect(total(page, '0')).toBeVisible()
    await expect(page.getByText(NO_ENTRIES)).toBeVisible()
    await expect(rows(page)).toHaveCount(0)
  })

  test.describe('adding water', () => {
    for (const { name, amount } of [
      { name: 'Glass', amount: '8' },
      { name: 'Bottle', amount: '16' },
      { name: 'Gallon', amount: '128' },
    ]) {
      test(`logs a ${name} with one tap and keeps it after a reload`, async ({ page }) => {
        const dialog = await openAdd(page)

        await button(dialog, `${name} ${amount} fl oz`).click()

        await expect(dialog).toHaveCount(0)
        for (const reload of [false, true]) {
          if (reload) await page.reload()
          await expect(total(page, amount)).toBeVisible()
          await expect(rows(page)).toHaveCount(1)
          await expect(rows(page)).toContainText(`${amount} fl oz`)
          await expect(page.getByText(NO_ENTRIES)).toHaveCount(0)
        }
      })
    }

    test('shows the time of the entry in the time zone of the device', async ({ page }) => {
      const before = timeOfDay(Date.now())
      await button(await openAdd(page), 'Glass 8 fl oz').click()
      await expect(rows(page)).toHaveCount(1)
      const after = timeOfDay(Date.now())

      const text = (await rows(page).innerText()).replaceAll('\u202f', ' ')

      expect([before, after].some((time) => text.includes(time.replaceAll('\u202f', ' ')))).toBe(
        true,
      )
    })

    test('adds custom amounts to the total and lists the newest first', async ({ page }) => {
      for (const amount of ['0.1', '0.2', '12,5']) {
        const dialog = await openAdd(page)
        await amountField(dialog).fill(amount)
        await amountField(dialog).press('Enter')
        await expect(dialog).toHaveCount(0)
      }

      await expect(total(page, '12.8')).toBeVisible()
      await expect(rows(page)).toContainText(['12.5 fl oz', '0.2 fl oz', '0.1 fl oz'])
      await page.reload()
      await expect(total(page, '12.8')).toBeVisible()
      await expect(rows(page)).toContainText(['12.5 fl oz', '0.2 fl oz', '0.1 fl oz'])
    })

    for (const amount of ['', '0', '-8', '8.25', '128.1', 'eight']) {
      test(`rejects the amount "${amount}" without sending it`, async ({ page }) => {
        const posts = postsFrom(page)
        const dialog = await openAdd(page)
        await amountField(dialog).fill(amount)

        await button(dialog, 'Add').click()

        await expect(dialog.getByText(AMOUNT_MESSAGE)).toBeVisible()
        await expect(amountField(dialog)).toHaveAttribute('aria-invalid', 'true')
        expect(posts).toEqual([])
      })
    }

    for (const way of ['Cancel', 'Escape']) {
      test(`logs nothing when the dialog is closed with ${way}`, async ({ page }) => {
        const dialog = await openAdd(page)
        await amountField(dialog).fill('12')

        if (way === 'Cancel') await button(dialog, 'Cancel').click()
        else await page.keyboard.press('Escape')

        await expect(dialog).toHaveCount(0)
        await expect(rows(page)).toHaveCount(0)
        expect(await entriesToday(page)).toEqual([])
      })
    }

    test('sends one request for a double click', async ({ page }) => {
      const posts = postsFrom(page)
      const release = await holdPosts(page)
      const glass = button(await openAdd(page), 'Glass 8 fl oz')

      await glass.dblclick()

      await expect(glass).toBeDisabled()
      release()
      await expect(rows(page)).toHaveCount(1)
      expect(posts).toHaveLength(1)
    })

    for (const [name, fail] of REQUEST_FAILURES) {
      test(`keeps the amount and shows an error when the request ${name}`, async ({ page }) => {
        const failing = await routeWater(page, 'POST', fail)
        const dialog = await openAdd(page)
        await amountField(dialog).fill('12')

        await button(dialog, 'Add').click()

        await expect(dialog.getByRole('alert')).toHaveText(FAILED_MESSAGE)
        await expect(amountField(dialog)).toHaveValue('12')
        await failing.dispose()
        await button(dialog, 'Add').click()
        await expect(dialog).toHaveCount(0)
        await expect(total(page, '12')).toBeVisible()
      })
    }

    test.describe('when the answer is lost after the server saved the entry', () => {
      test.beforeEach(async ({ page }) => {
        await routeWater(page, 'POST', async (route) => {
          await route.fetch()
          await route.abort()
        })
        const dialog = await openAdd(page)
        await button(dialog, 'Glass 8 fl oz').click()
        await expect(dialog.getByRole('alert')).toHaveText(FAILED_MESSAGE)
        await page.unrouteAll()
      })

      test('logs it once when the user tries again', async ({ page }) => {
        await button(page, 'Glass 8 fl oz').click()

        await expect(total(page, '8')).toBeVisible()
        await expect(rows(page)).toHaveCount(1)
        expect(await entriesToday(page)).toHaveLength(1)
      })

      test('changes it when the user picks another amount', async ({ page }) => {
        await button(page, 'Bottle 16 fl oz').click()

        await expect(total(page, '16')).toBeVisible()
        await expect(rows(page)).toHaveCount(1)
        expect((await entriesToday(page)).map(({ amount }) => amount)).toEqual([16])
      })

      test('shows it when the user closes the dialog', async ({ page }) => {
        await button(page, 'Cancel').click()

        await expect(total(page, '8')).toBeVisible()
        await expect(rows(page)).toHaveCount(1)
      })
    })
  })

  test.describe('changing an entry', () => {
    test.beforeEach(async ({ page }) => {
      await createEntry(page, 8)
      await createEntry(page, 16)
      await page.reload()
      await expect(total(page, '24')).toBeVisible()
    })

    test('saves a new amount and updates the total', async ({ page }) => {
      const dialog = await openEdit(page, '8')
      await expect(amountField(dialog)).toHaveValue('8')
      await amountField(dialog).fill('10.5')

      await button(dialog, 'Save').click()

      await expect(dialog).toHaveCount(0)
      for (const reload of [false, true]) {
        if (reload) await page.reload()
        await expect(total(page, '26.5')).toBeVisible()
        await expect(rows(page)).toContainText(['16 fl oz', '10.5 fl oz'])
      }
    })

    test('rejects an invalid amount', async ({ page }) => {
      const dialog = await openEdit(page, '8')
      await amountField(dialog).fill('200')

      await button(dialog, 'Save').click()

      await expect(dialog.getByText(AMOUNT_MESSAGE)).toBeVisible()
      await button(dialog, 'Cancel').click()
      await expect(total(page, '24')).toBeVisible()
    })

    test('deletes the entry only after confirming', async ({ page }) => {
      const first = await openDelete(page, '8')
      await button(first, 'Keep it').click()
      await expect(first).toHaveCount(0)
      await expect(rows(page)).toHaveCount(2)

      const second = await openDelete(page, '8')
      await button(second, 'Delete').click()

      await expect(second).toHaveCount(0)
      for (const reload of [false, true]) {
        if (reload) await page.reload()
        await expect(total(page, '16')).toBeVisible()
        await expect(rows(page)).toContainText(['16 fl oz'])
      }
    })

    for (const [name, fail] of REQUEST_FAILURES) {
      test(`shows an error and keeps the entry when the edit ${name}`, async ({ page }) => {
        await routeWater(page, 'PATCH', fail)
        const dialog = await openEdit(page, '8')
        await amountField(dialog).fill('10')

        await button(dialog, 'Save').click()

        await expect(dialog.getByRole('alert')).toHaveText(FAILED_MESSAGE)
        await expect(amountField(dialog)).toHaveValue('10')
        await button(dialog, 'Cancel').click()
        await expect(total(page, '24')).toBeVisible()
      })

      test(`shows an error and keeps the entry when the deletion ${name}`, async ({ page }) => {
        await routeWater(page, 'DELETE', fail)
        const dialog = await openDelete(page, '8')

        await button(dialog, 'Delete').click()

        await expect(dialog.getByRole('alert')).toHaveText(FAILED_MESSAGE)
        await button(dialog, 'Keep it').click()
        await expect(rows(page)).toHaveCount(2)
      })
    }

    test('shows an edit whose answer was lost after the user decides not to delete', async ({
      page,
    }) => {
      await routeWater(page, 'PATCH', async (route) => {
        await route.fetch()
        await route.abort()
      })
      const dialog = await openEdit(page, '8')
      await amountField(dialog).fill('10')
      await button(dialog, 'Save').click()
      await expect(dialog.getByRole('alert')).toHaveText(FAILED_MESSAGE)
      await button(dialog, 'Delete').click()

      await button(page, 'Keep it').click()

      await expect(total(page, '26')).toBeVisible()
      await expect(rows(page)).toContainText(['16 fl oz', '10 fl oz'])
    })

    test('removes an entry that was already deleted somewhere else', async ({ page }) => {
      const [, glass] = await entriesToday(page)
      if (!glass) throw new Error('Missing entry')
      const dialog = await openDelete(page, '8')
      await page.request.delete(`/api/water-entries/${glass.id}`)

      await button(dialog, 'Delete').click()

      await expect(dialog).toHaveCount(0)
      await expect(total(page, '16')).toBeVisible()
    })
  })

  for (const [name, fail] of REQUEST_FAILURES) {
    test(`offers to try again when loading the day ${name}`, async ({ page }) => {
      await createEntry(page, 8)
      await routeWater(page, 'GET', fail)
      await page.reload()
      await expect(page.getByRole('main').getByRole('alert')).toHaveText(FAILED_MESSAGE)
      await expect(button(page, 'Add water')).toHaveCount(0)

      await page.unrouteAll()
      await button(page, 'Try again').click()

      await expect(total(page, '8')).toBeVisible()
      await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0)
    })
  }

  test('starts an empty log when the day changes on an open page', async ({ page }) => {
    const opened = Date.now()
    await createEntry(page, 8)
    await page.clock.install({ time: opened })
    await page.reload()
    await expect(total(page, '8')).toBeVisible()

    await page.clock.fastForward(DAY_MS)

    await expect(page.getByText(longDate(opened + DAY_MS))).toBeVisible()
    await expect(total(page, '0')).toBeVisible()
    await expect(rows(page)).toHaveCount(0)
  })

  test.describe('water entries API', () => {
    test('puts an entry on the day it has in the requested time zone', async ({ page }) => {
      const entry = await createEntry(page, 8)
      const instant = Date.parse(entry.loggedAt)

      for (const timeZone of ['Pacific/Kiritimati', 'Pacific/Honolulu']) {
        const today = await entriesOn(page, dateIn(timeZone, instant), timeZone)
        const yesterday = await entriesOn(page, dateIn(timeZone, instant - DAY_MS), timeZone)
        const tomorrow = await entriesOn(page, dateIn(timeZone, instant + DAY_MS), timeZone)

        expect(today).toContainEqual(entry)
        expect(yesterday).not.toContainEqual(entry)
        expect(tomorrow).not.toContainEqual(entry)
      }
    })

    test('saves one entry per request id and keeps the first amount', async ({ page }) => {
      const requestId = randomUUID()
      const first = await page.request.post('/api/water-entries', {
        data: { amount: 8, requestId },
      })
      const second = await page.request.post('/api/water-entries', {
        data: { amount: 16, requestId },
      })

      const saved = WaterEntry.parse(await first.json())
      expect(saved.amount).toBe(8)
      expect(WaterEntry.parse(await second.json())).toEqual(saved)
      expect(await entriesToday(page)).toEqual([saved])
    })

    for (const { problem, data } of [
      { problem: 'no water', data: { amount: 0, requestId: randomUUID() } },
      { problem: 'too much water', data: { amount: 128.1, requestId: randomUUID() } },
      { problem: 'two decimals', data: { amount: 8.25, requestId: randomUUID() } },
      { problem: 'an amount that is text', data: { amount: '8', requestId: randomUUID() } },
      { problem: 'a malformed request id', data: { amount: 8, requestId: 'glass' } },
      { problem: 'no request id', data: { amount: 8 } },
    ]) {
      test(`answers 400 to a new entry with ${problem}`, async ({ page }) => {
        const answer = await page.request.post('/api/water-entries', { data })

        expect(answer.status()).toBe(400)
        expect(await entriesToday(page)).toEqual([])
      })
    }

    for (const [date, timeZone] of [
      ['2026-02-30', 'UTC'],
      ['today', 'UTC'],
      ['2026-12-22', 'Mars/Olympus'],
    ] as const) {
      test(`answers 400 to the day ${date} in ${timeZone}`, async ({ page }) => {
        const answer = await page.request.get('/api/water-entries', { params: { date, timeZone } })

        expect(answer.status()).toBe(400)
      })
    }

    test('answers 400 to an edit with an invalid amount and keeps the entry', async ({ page }) => {
      const entry = await createEntry(page, 8)

      const answer = await page.request.patch(`/api/water-entries/${entry.id}`, {
        data: { amount: 200 },
      })

      expect(answer.status()).toBe(400)
      expect(await entriesToday(page)).toEqual([entry])
    })

    for (const id of ['999999999', 'first']) {
      test(`answers 404 to an edit and a deletion of the unknown entry ${id}`, async ({ page }) => {
        const path = `/api/water-entries/${id}`

        expect((await page.request.patch(path, { data: { amount: 8 } })).status()).toBe(404)
        expect((await page.request.delete(path)).status()).toBe(404)
      })
    }
  })
})
