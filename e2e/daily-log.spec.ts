import { randomUUID } from 'node:crypto'
import type { Disposable, Locator, Page, Route } from '@playwright/test'
import {
  REQUEST_FAILURES,
  expect,
  header,
  holdPosts,
  homeTitle,
  logIn,
  logOut,
  logOutButton,
  openSettings,
  postsFrom,
  test,
} from './auth'
import { Problem } from './problem.model'
import type { RequestHeaders } from './request-headers.model'
import type { Tap } from './tap.model'
import { WaterEntry } from './water-entry.model'

const TIME_ZONE = 'America/Chicago'
const UNDO_MS = 5000
const SECONDS_LEFT = 60
const DAY_MS = 24 * 60 * 60 * 1000
const FAILED_MESSAGE = 'Something went wrong. Please try again later.'
const AMOUNT_MESSAGE = 'Enter 0.1 to 128 fl oz with up to one decimal place.'
const NO_ENTRIES = 'No entries today'

test.use({ timezoneId: TIME_ZONE })

const longDate = (instant: number, timeZone: string = TIME_ZONE): string =>
  new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeZone }).format(instant)

const midnight = (daysAhead: number): number =>
  Temporal.Now.plainDateISO(TIME_ZONE).add({ days: daysAhead }).toZonedDateTime(TIME_ZONE)
    .epochMilliseconds

const shortDate = (instant: number): string =>
  new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: TIME_ZONE })
    .format(instant)
    .replace(/, \d+$/, '')

const timeOfDay = (instant: number): string =>
  new Intl.DateTimeFormat('en-US', { timeStyle: 'short', timeZone: TIME_ZONE }).format(instant)

const tappedAt = (at: string, date: string): Tap => ({
  at,
  date,
  timeZone: TIME_ZONE,
})

const newRequest = (): RequestHeaders => ({ 'Idempotency-Key': randomUUID() })

const createEntry = async (page: Page, amount: number): Promise<WaterEntry> => {
  const answer = await page.request.post('/api/water-entries', {
    data: { amount },
    headers: newRequest(),
  })
  expect(answer.status()).toBe(201)
  return WaterEntry.parse(await answer.json())
}

const deleteEntry = async (page: Page, id: number): Promise<number> =>
  (await page.request.delete(`/api/water-entries/${id}`, { headers: newRequest() })).status()

let lastCleared = 0

const clearEntries = async (page: Page): Promise<void> => {
  const { id: last } = await createEntry(page, 8)
  for (let id = lastCleared + 1; id <= last; id++) {
    expect([204, 404]).toContain(await deleteEntry(page, id))
  }
  lastCleared = last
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

const openOther = async (page: Page): Promise<Locator> => {
  await button(page, 'Other amount').click()
  const dialog = page.getByRole('dialog', { name: 'Another amount' })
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

const requestsFrom = (page: Page, method: string): string[] => {
  const requests: string[] = []
  page.on('request', (request) => {
    if (request.method() === method) requests.push(request.url())
  })
  return requests
}

const openOnAnotherDevice = async (page: Page): Promise<Page> => {
  const { cookies } = await page.context().storageState()
  const browser = page.context().browser()
  if (!browser) throw new Error('Missing browser')
  const { origin } = new URL(page.url())
  const context = await browser.newContext({
    baseURL: origin,
    timezoneId: TIME_ZONE,
    storageState: { cookies, origins: [] },
  })
  const other = await context.newPage()
  await other.goto('/')
  await expect(other.getByText(longDate(Date.now()))).toBeVisible()
  return other
}

const openBeforeMidnight = async (page: Page): Promise<void> => {
  await page.clock.install({ time: midnight(1) - SECONDS_LEFT * 1000 })
  await page.reload()
  await expect(page.getByText(longDate(Date.now()))).toBeVisible()
}

const passMidnight = (page: Page): Promise<void> => page.clock.fastForward(SECONDS_LEFT * 1000)

const loseAnswer = async (route: Route): Promise<void> => {
  await route.fetch()
  await route.abort()
}

test.describe('daily log', () => {
  test.beforeEach(async ({ page }) => {
    await logIn(page)
    await clearEntries(page)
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

  test.describe('the usual amounts', () => {
    for (const { name, amount } of [
      { name: 'Glass', amount: '8' },
      { name: 'Bottle', amount: '16' },
      { name: 'Gallon', amount: '128' },
    ]) {
      test(`logs a ${name} with one tap and keeps it after a reload`, async ({ page }) => {
        await button(page, `${name} ${amount} fl oz`).click()

        for (const reload of [false, true]) {
          if (reload) await page.reload()
          await expect(total(page, amount)).toBeVisible()
          await expect(rows(page)).toHaveCount(1)
          await expect(rows(page)).toContainText(`${amount} fl oz`)
          await expect(page.getByText(NO_ENTRIES)).toHaveCount(0)
        }
      })
    }

    test('shows how much is left until the goal is reached', async ({ page }) => {
      await expect(page.getByText('64 to go')).toBeVisible()

      await button(page, 'Bottle 16 fl oz').click()
      await expect(page.getByText('48 to go')).toBeVisible()

      await button(page, 'Gallon 128 fl oz').click()
      await expect(page.getByText('Goal reached')).toBeVisible()
    })

    test('shows the time of the entry in the time zone of the device', async ({ page }) => {
      const before = timeOfDay(Date.now())
      await button(page, 'Glass 8 fl oz').click()
      await expect(rows(page)).toHaveCount(1)
      const after = timeOfDay(Date.now())

      await page.reload()

      const text = (await rows(page).innerText()).replaceAll('\u202f', ' ')
      expect([before, after].some((time) => text.includes(time.replaceAll('\u202f', ' ')))).toBe(
        true,
      )
    })

    test('counts every quick tap before the server answers', async ({ page }) => {
      const posts = postsFrom(page)
      const release = await holdPosts(page)

      for (const name of ['Glass 8 fl oz', 'Bottle 16 fl oz', 'Glass 8 fl oz']) {
        await button(page, name).click()
      }

      await expect(total(page, '32')).toBeVisible()
      await expect(rows(page)).toContainText(['Saving…', 'Saving…', 'Saving…'])
      release()
      for (const reload of [false, true]) {
        if (reload) await page.reload()
        await expect(rows(page).getByRole('button', { name: 'Water' })).toHaveCount(3)
        await expect(rows(page)).toHaveCount(3)
        await expect(total(page, '32')).toBeVisible()
      }
      expect(posts).toHaveLength(3)
    })

    for (const [name, fail] of [
      ...REQUEST_FAILURES,
      ['loses its answer after the server saved it', loseAnswer],
    ] as const) {
      test(`offers to retry a tap whose request ${name}`, async ({ page }) => {
        const failing = await routeWater(page, 'POST', fail)
        await button(page, 'Glass 8 fl oz').click()
        await expect(rows(page)).toContainText(['Not saved'])
        await expect(total(page, '0')).toBeVisible()
        await failing.dispose()

        await button(page, 'Retry').click()

        for (const reload of [false, true]) {
          if (reload) await page.reload()
          await expect(total(page, '8')).toBeVisible()
          await expect(rows(page)).toHaveCount(1)
          await expect(rows(page)).not.toContainText('Not saved')
        }
      })
    }
  })

  test.describe('a tap that was not saved', () => {
    for (const [name, fail] of REQUEST_FAILURES) {
      test(`goes away with Dismiss when its request ${name}`, async ({ page }) => {
        await routeWater(page, 'POST', fail)
        await button(page, 'Glass 8 fl oz').click()
        await expect(rows(page)).toContainText(['Not saved'])

        await button(page, 'Dismiss').click()

        for (const reload of [false, true]) {
          if (reload) await page.reload()
          await expect(page.getByText(NO_ENTRIES)).toBeVisible()
          await expect(total(page, '0')).toBeVisible()
        }
      })
    }

    test('is still there after the page closes, and Retry saves it', async ({ page }) => {
      const failing = await routeWater(page, 'POST', (route) => route.abort())
      await button(page, 'Glass 8 fl oz').click()
      await expect(rows(page)).toContainText(['Not saved'])
      await failing.dispose()

      await page.reload()

      await expect(rows(page)).toContainText(['Not saved'])
      await expect(total(page, '0')).toBeVisible()
      await button(page, 'Retry').click()
      for (const reload of [false, true]) {
        if (reload) await page.reload()
        await expect(total(page, '8')).toBeVisible()
        await expect(rows(page)).toHaveCount(1)
        await expect(rows(page)).not.toContainText('Not saved')
      }
    })

    test('is sent again when the page closed before the request arrived', async ({ page }) => {
      const stuck = await routeWater(page, 'POST', () => new Promise(() => undefined))
      await button(page, 'Glass 8 fl oz').click()
      await expect(rows(page)).toContainText(['Saving…'])

      await page.reload()

      await expect(rows(page)).toContainText(['Saving…'])
      await stuck.dispose()
      for (const reload of [false, true]) {
        if (reload) await page.reload()
        await expect(total(page, '8')).toBeVisible()
        await expect(rows(page)).toHaveCount(1)
        await expect(rows(page)).toContainText('8 so far')
      }
    })

    test('is forgotten after logging out', async ({ page }) => {
      const failing = await routeWater(page, 'POST', (route) => route.abort())
      await button(page, 'Glass 8 fl oz').click()
      await expect(rows(page)).toContainText(['Not saved'])
      await failing.dispose()
      await openSettings(page)
      await logOut(page)

      await logIn(page)

      await expect(page.getByText(NO_ENTRIES)).toBeVisible()
      await expect(rows(page)).toHaveCount(0)
    })

    test('shows the entry after Dismiss when the server did save it', async ({ page }) => {
      await routeWater(page, 'POST', loseAnswer)
      await button(page, 'Glass 8 fl oz').click()
      await expect(rows(page)).toContainText(['Not saved'])

      await button(page, 'Dismiss').click()

      await expect(total(page, '8')).toBeVisible()
      await expect(rows(page)).toHaveCount(1)
      await expect(rows(page)).not.toContainText('Not saved')
    })

    test('stays after Retry when the entry it saved was deleted', async ({ page }) => {
      await page.clock.install()
      await page.reload()
      const failing = await routeWater(page, 'POST', loseAnswer)
      await button(page, 'Glass 8 fl oz').click()
      await expect(rows(page)).toContainText(['Not saved'])
      await failing.dispose()
      await button(page, 'Bottle 16 fl oz').click()
      await expect(total(page, '24')).toBeVisible()
      await button(await openEdit(page, '8'), 'Delete').click()
      await page.clock.fastForward(UNDO_MS)
      await expect(rows(page)).toHaveCount(2)
      const retried = page.waitForResponse((answer) => answer.request().method() === 'POST')

      await button(page, 'Retry').click()

      await retried
      await expect(rows(page).filter({ hasText: 'Saving…' })).toHaveCount(0)
      await expect(rows(page).filter({ hasText: 'Not saved' })).toHaveCount(1)
      await expect(total(page, '16')).toBeVisible()
      await button(page, 'Dismiss').click()
      for (const reload of [false, true]) {
        if (reload) await page.reload()
        await expect(rows(page)).toHaveCount(1)
        await expect(rows(page)).toContainText('16 fl oz')
        await expect(total(page, '16')).toBeVisible()
      }
    })
  })

  test.describe('another amount', () => {
    test('adds each amount to the total and lists the newest first', async ({ page }) => {
      for (const amount of ['0.1', '0.2', '12,5']) {
        const dialog = await openOther(page)
        await amountField(dialog).fill(amount)
        await amountField(dialog).press('Enter')
        await expect(dialog).toHaveCount(0)
      }

      for (const reload of [false, true]) {
        if (reload) await page.reload()
        await expect(total(page, '12.8')).toBeVisible()
        await expect(rows(page)).toContainText(['12.5 fl oz', '0.2 fl oz', '0.1 fl oz'])
        await expect(rows(page)).toContainText(['12.8 so far', '0.3 so far', '0.1 so far'])
      }
    })

    for (const amount of ['', '0', '-8', '8.25', '128.1', 'eight']) {
      test(`rejects the amount "${amount}" without sending it`, async ({ page }) => {
        const posts = postsFrom(page)
        const dialog = await openOther(page)
        await amountField(dialog).fill(amount)

        await button(dialog, 'Add').click()

        await expect(dialog.getByText(AMOUNT_MESSAGE)).toBeVisible()
        await expect(amountField(dialog)).toHaveAttribute('aria-invalid', 'true')
        expect(posts).toEqual([])
      })
    }

    for (const way of ['Cancel', 'Escape']) {
      test(`logs nothing when the dialog is closed with ${way}`, async ({ page }) => {
        const dialog = await openOther(page)
        await amountField(dialog).fill('12')

        if (way === 'Cancel') await button(dialog, 'Cancel').click()
        else await page.keyboard.press('Escape')

        await expect(dialog).toHaveCount(0)
        await page.reload()
        await expect(total(page, '0')).toBeVisible()
      })
    }

    test('sends one request for a double click', async ({ page }) => {
      const posts = postsFrom(page)
      const release = await holdPosts(page)
      const dialog = await openOther(page)
      await amountField(dialog).fill('12')

      await button(dialog, 'Add').dblclick()

      await expect(button(dialog, 'Add')).toBeDisabled()
      release()
      await expect(dialog).toHaveCount(0)
      await expect(rows(page)).toHaveCount(1)
      expect(posts).toHaveLength(1)
    })

    for (const [name, fail] of REQUEST_FAILURES) {
      test(`keeps the amount and shows an error when the request ${name}`, async ({ page }) => {
        const failing = await routeWater(page, 'POST', fail)
        const dialog = await openOther(page)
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

    test('asks to check the amount when the server refuses it', async ({ page }) => {
      await routeWater(page, 'POST', (route) =>
        route.fulfill({
          status: 400,
          contentType: 'application/problem+json',
          json: {
            status: 400,
            code: 'invalid_input',
            detail: 'Some of the input is not valid',
            errors: [{ field: 'amount', detail: 'Too big' }],
          },
        }),
      )
      const dialog = await openOther(page)
      await amountField(dialog).fill('12')

      await button(dialog, 'Add').click()

      await expect(dialog.getByRole('alert')).toHaveText('Check what you entered and try again.')
      await expect(amountField(dialog)).toHaveValue('12')
    })

    test.describe('when the answer is lost after the server saved the entry', () => {
      test.beforeEach(async ({ page }) => {
        const failing = await routeWater(page, 'POST', loseAnswer)
        const dialog = await openOther(page)
        await amountField(dialog).fill('12')
        await button(dialog, 'Add').click()
        await expect(dialog.getByRole('alert')).toHaveText(FAILED_MESSAGE)
        await failing.dispose()
      })

      test('logs it once when the user tries again', async ({ page }) => {
        await button(page, 'Add').click()

        for (const reload of [false, true]) {
          if (reload) await page.reload()
          await expect(total(page, '12')).toBeVisible()
          await expect(rows(page)).toHaveCount(1)
        }
      })

      test('changes it when the user types another amount', async ({ page }) => {
        await amountField(page.getByRole('dialog')).fill('20')

        await button(page, 'Add').click()

        for (const reload of [false, true]) {
          if (reload) await page.reload()
          await expect(total(page, '20')).toBeVisible()
          await expect(rows(page)).toHaveCount(1)
        }
      })

      test('saves the first amount when the user returns to it', async ({ page }) => {
        const dialog = page.getByRole('dialog')
        const failing = await routeWater(page, 'PATCH', loseAnswer)
        await amountField(dialog).fill('20')
        const lost = page.waitForEvent('requestfailed')
        await button(dialog, 'Add').click()
        await lost
        await expect(dialog.getByRole('alert')).toHaveText(FAILED_MESSAGE)
        await failing.dispose()
        await amountField(dialog).fill('12')

        await button(dialog, 'Add').click()

        await expect(dialog).toHaveCount(0)
        for (const reload of [false, true]) {
          if (reload) await page.reload()
          await expect(total(page, '12')).toBeVisible()
          await expect(rows(page)).toHaveCount(1)
        }
      })

      test('shows it when the user closes the dialog', async ({ page }) => {
        await button(page, 'Cancel').click()

        await expect(total(page, '12')).toBeVisible()
        await expect(rows(page)).toHaveCount(1)
      })
    })
  })

  test.describe('changing an entry', () => {
    test.beforeEach(async ({ page }) => {
      await createEntry(page, 8)
      await createEntry(page, 16)
      await page.clock.install()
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
    }

    test('says that an entry deleted somewhere else no longer exists', async ({ page }) => {
      const { id } = await createEntry(page, 4)
      await page.reload()
      const dialog = await openEdit(page, '4')
      await amountField(dialog).fill('10')
      expect(await deleteEntry(page, id)).toBe(204)

      await button(dialog, 'Save').click()

      await expect(dialog.getByRole('alert')).toHaveText('This item no longer exists.')
      await button(dialog, 'Cancel').click()
      await expect(rows(page)).toHaveCount(2)
      await expect(total(page, '24')).toBeVisible()
    })

    test.describe('when the answer to an edit is lost after the server saved it', () => {
      test.beforeEach(async ({ page }) => {
        const failing = await routeWater(page, 'PATCH', loseAnswer)
        const dialog = await openEdit(page, '8')
        await amountField(dialog).fill('10')
        await button(dialog, 'Save').click()
        await expect(dialog.getByRole('alert')).toHaveText(FAILED_MESSAGE)
        await failing.dispose()
      })

      test('shows it when the user closes the dialog', async ({ page }) => {
        await button(page, 'Cancel').click()

        await expect(total(page, '26')).toBeVisible()
        await expect(rows(page)).toContainText(['16 fl oz', '10 fl oz'])
      })

      test('saves the amount the user types next', async ({ page }) => {
        await amountField(page.getByRole('dialog')).fill('12')

        await button(page, 'Save').click()

        for (const reload of [false, true]) {
          if (reload) await page.reload()
          await expect(total(page, '28')).toBeVisible()
          await expect(rows(page)).toContainText(['16 fl oz', '12 fl oz'])
        }
      })

      test('saves the first amount when the user returns to it', async ({ page }) => {
        const dialog = page.getByRole('dialog')
        const failing = await routeWater(page, 'PATCH', async (route) => {
          const response = await route.fetch()
          const { amount } = WaterEntry.parse(await response.json())
          await (amount === 12 ? route.abort() : route.fulfill({ response }))
        })
        await amountField(dialog).fill('12')
        const lost = page.waitForEvent('requestfailed')
        await button(dialog, 'Save').click()
        await lost
        await expect(dialog.getByRole('alert')).toHaveText(FAILED_MESSAGE)
        await failing.dispose()
        await amountField(dialog).fill('10')

        await button(dialog, 'Save').click()

        await expect(dialog).toHaveCount(0)
        for (const reload of [false, true]) {
          if (reload) await page.reload()
          await expect(total(page, '26')).toBeVisible()
          await expect(rows(page)).toContainText(['16 fl oz', '10 fl oz'])
        }
      })
    })

    test('deletes an entry five seconds after Delete', async ({ page }) => {
      const deletions = requestsFrom(page, 'DELETE')
      await button(await openEdit(page, '8'), 'Delete').click()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(rows(page)).toContainText(['16 fl oz', 'Removed 8 fl oz'])
      await expect(button(page, 'Undo')).toBeVisible()
      await expect(total(page, '16')).toBeVisible()
      expect(deletions).toEqual([])

      await page.clock.fastForward(UNDO_MS)

      for (const reload of [false, true]) {
        if (reload) await page.reload()
        await expect(rows(page)).toHaveCount(1)
        await expect(rows(page)).toContainText('16 fl oz')
        await expect(total(page, '16')).toBeVisible()
      }
      expect(deletions).toHaveLength(1)
    })

    test('keeps an entry after Undo', async ({ page }) => {
      const deletions = requestsFrom(page, 'DELETE')
      const before = await rows(page).allInnerTexts()
      await button(await openEdit(page, '8'), 'Delete').click()

      await button(page, 'Undo').click()

      await page.clock.fastForward(UNDO_MS)
      for (const reload of [false, true]) {
        if (reload) await page.reload()
        await expect(total(page, '24')).toBeVisible()
        expect(await rows(page).allInnerTexts()).toEqual(before)
      }
      expect(deletions).toEqual([])
    })

    test('finishes a deletion when the page closes before the five seconds end', async ({
      page,
    }) => {
      await button(await openEdit(page, '8'), 'Delete').click()
      await expect(button(page, 'Undo')).toBeVisible()

      await page.reload()

      await expect(button(page, 'Undo')).toBeVisible()
      await page.clock.fastForward(UNDO_MS)
      for (const reload of [false, true]) {
        if (reload) await page.reload()
        await expect(total(page, '16')).toBeVisible()
        await expect(rows(page)).toHaveCount(1)
      }
    })

    for (const [name, fail] of REQUEST_FAILURES) {
      test(`offers to retry when the deletion ${name}`, async ({ page }) => {
        const failing = await routeWater(page, 'DELETE', fail)
        await button(await openEdit(page, '8'), 'Delete').click()
        await page.clock.fastForward(UNDO_MS)
        await expect(rows(page)).toContainText(['16 fl oz', 'Not deleted'])
        await expect(total(page, '24')).toBeVisible()
        await failing.dispose()

        await button(page, 'Retry').click()

        for (const reload of [false, true]) {
          if (reload) await page.reload()
          await expect(total(page, '16')).toBeVisible()
          await expect(rows(page)).toHaveCount(1)
        }
      })
    }

    test('removes an entry that was already deleted somewhere else', async ({ page }) => {
      const { id } = await createEntry(page, 4)
      await page.reload()
      await button(await openEdit(page, '4'), 'Delete').click()
      expect(await deleteEntry(page, id)).toBe(204)

      await page.clock.fastForward(UNDO_MS)

      await expect(rows(page)).toHaveCount(2)
      await expect(total(page, '24')).toBeVisible()
    })
  })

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

  test('starts an empty log when the day changes while the page loads', async ({ page }) => {
    const opened = Date.now()
    await createEntry(page, 8)
    await page.clock.install({ time: opened })
    const { promise: midnight, resolve: runScripts } = Promise.withResolvers<void>()
    await page.route('**/_next/static/**/*.js', async (route) => {
      await midnight
      await route.continue()
    })
    await page.reload({ waitUntil: 'commit' })
    await expect(total(page, '8')).toBeVisible()

    await page.clock.fastForward(DAY_MS)
    runScripts()

    await expect(page.getByText(longDate(opened + DAY_MS))).toBeVisible()
    await expect(total(page, '0')).toBeVisible()
    await expect(rows(page)).toHaveCount(0)
  })

  test.describe('when the day changes on an open page', () => {
    test('saves a tap that waits for the network in the day of the tap', async ({ page }) => {
      const release = await holdPosts(page)
      await openBeforeMidnight(page)
      await button(page, 'Glass 8 fl oz').click()
      await expect(rows(page)).toContainText(['Saving…'])
      await passMidnight(page)
      await expect(page.getByText(longDate(midnight(1)))).toBeVisible()
      await expect(total(page, '0')).toBeVisible()
      const saved = page.waitForResponse((answer) => answer.request().method() === 'POST')

      release()

      await saved
      await expect(rows(page)).toHaveCount(0)
      const other = await openOnAnotherDevice(page)
      await expect(total(other, '8')).toBeVisible()
      await expect(rows(other)).toContainText(['11:59 PM'])
    })

    test('keeps a tap that was not saved and Retry saves it in its day', async ({ page }) => {
      await openBeforeMidnight(page)
      const failing = await routeWater(page, 'POST', (route) => route.abort())
      await button(page, 'Glass 8 fl oz').click()
      await expect(rows(page)).toContainText(['Not saved'])
      await failing.dispose()

      await passMidnight(page)

      await expect(page.getByText(longDate(midnight(1)))).toBeVisible()
      await expect(rows(page)).toContainText([`${shortDate(Date.now())}, 11:59 PM`])
      await expect(rows(page)).toContainText(['Not saved'])
      await button(page, 'Retry').click()
      await expect(rows(page)).toContainText(['Saved'])
      await expect(button(page, 'Retry')).toHaveCount(0)
      await expect(total(page, '0')).toBeVisible()
      await page.reload()
      await expect(rows(page)).toHaveCount(0)
      const other = await openOnAnotherDevice(page)
      await expect(total(other, '8')).toBeVisible()
      await expect(rows(other)).toContainText(['11:59 PM'])
    })

    test('finishes a deletion that was waiting for Undo', async ({ page }) => {
      await createEntry(page, 8)
      await openBeforeMidnight(page)
      await page.clock.fastForward((SECONDS_LEFT - 3) * 1000)
      const deleted = page.waitForResponse((answer) => answer.request().method() === 'DELETE')
      await button(await openEdit(page, '8'), 'Delete').click()
      await page.clock.fastForward(3000)
      await expect(page.getByText(longDate(midnight(1)))).toBeVisible()

      await page.clock.fastForward(UNDO_MS)

      expect((await deleted).status()).toBe(204)
      await expect(rows(page)).toHaveCount(0)
      await expect(rows(await openOnAnotherDevice(page))).toHaveCount(0)
    })

    test('offers to retry a deletion of the day before that failed', async ({ page }) => {
      await createEntry(page, 8)
      await openBeforeMidnight(page)
      const failing = await routeWater(page, 'DELETE', (route) => route.abort())
      await button(await openEdit(page, '8'), 'Delete').click()
      await page.clock.fastForward(UNDO_MS)
      await expect(rows(page)).toContainText(['Not deleted'])
      await failing.dispose()

      await passMidnight(page)

      await expect(page.getByText(longDate(midnight(1)))).toBeVisible()
      await expect(rows(page)).toContainText(['Not deleted'])
      await expect(total(page, '0')).toBeVisible()
      await button(page, 'Retry').click()
      await expect(rows(page)).toHaveCount(0)
      await expect(rows(await openOnAnotherDevice(page))).toHaveCount(0)
    })

    test('keeps the amount being typed and logs it in the new day', async ({ page }) => {
      await openBeforeMidnight(page)
      const dialog = await openOther(page)
      await amountField(dialog).fill('12.5')

      await passMidnight(page)

      await expect(page.getByText(longDate(midnight(1)))).toBeVisible()
      await expect(amountField(dialog)).toHaveValue('12.5')
      await button(dialog, 'Add').click()
      await expect(dialog).toHaveCount(0)
      await expect(total(page, '12.5')).toBeVisible()
      await expect(rows(await openOnAnotherDevice(page))).toHaveCount(0)
    })

    test('stays open without a connection and shows the new day once it returns', async ({
      page,
      context,
    }) => {
      await openBeforeMidnight(page)
      await context.setOffline(true)
      await button(page, 'Glass 8 fl oz').click()
      await expect(rows(page)).toContainText(['Not saved'])
      const refused = page.waitForEvent('requestfailed')

      await passMidnight(page)

      await refused
      await expect(homeTitle(page)).toBeVisible()
      await expect(rows(page)).toContainText(['Not saved'])
      await context.setOffline(false)
      await page.clock.runFor(DAY_MS / 24 / 60)
      await expect(page.getByText(longDate(midnight(1)))).toBeVisible()
      await expect(rows(page)).toContainText(['Not saved'])
    })

    test('shows the new day after returning from Settings with Back', async ({ page }) => {
      await createEntry(page, 8)
      await openBeforeMidnight(page)
      await expect(total(page, '8')).toBeVisible()
      await openSettings(page)
      await passMidnight(page)

      await page.goBack()

      await expect(page.getByText(longDate(midnight(1)))).toBeVisible()
      await expect(total(page, '0')).toBeVisible()
    })
  })

  for (const { device, now, time } of [
    { device: 'ahead of', now: midnight(1) + 1000, time: '12:00 AM' },
    { device: 'behind', now: midnight(0) - SECONDS_LEFT * 1000, time: '11:59 PM' },
  ]) {
    test(`keeps a tap in the day on the screen when the device is ${device} the server`, async ({
      page,
    }) => {
      await page.clock.install({ time: now })
      await page.reload()
      await expect(page.getByText(longDate(now))).toBeVisible()

      await button(page, 'Glass 8 fl oz').click()

      await expect(rows(page)).toContainText(['8 so far'])
      for (const reload of [false, true]) {
        if (reload) await page.reload()
        await expect(page.getByText(longDate(now))).toBeVisible()
        await expect(total(page, '8')).toBeVisible()
        await expect(rows(page)).toContainText([time])
      }
    })
  }

  for (const timeZone of ['Pacific/Kiritimati', 'Pacific/Honolulu']) {
    test.describe(`on a device in ${timeZone}`, () => {
      test.use({ timezoneId: timeZone })

      test('shows the date and the entries of the day there', async ({ page }) => {
        await createEntry(page, 8)
        await page.reload()

        await expect(page.getByText(longDate(Date.now(), timeZone))).toBeVisible()
        await expect(total(page, '8')).toBeVisible()
      })
    })
  }

  test.describe('water entries API', () => {
    test('saves one entry per request id and keeps the first amount', async ({ page }) => {
      const headers = newRequest()
      const first = await page.request.post('/api/water-entries', { data: { amount: 8 }, headers })
      const second = await page.request.post('/api/water-entries', {
        data: { amount: 16 },
        headers,
      })

      const saved = WaterEntry.parse(await first.json())
      expect(saved.amount).toBe(8)
      expect(second.status()).toBe(201)
      expect(WaterEntry.parse(await second.json())).toEqual(saved)
      await page.reload()
      await expect(total(page, '8')).toBeVisible()
      await expect(rows(page)).toHaveCount(1)
    })

    test('logs an entry at the time of its tap', async ({ page }) => {
      const date = Temporal.Now.plainDateISO(TIME_ZONE).subtract({ days: 3 }).toString()
      const at = new Date(midnight(-3) + 1000).toISOString()

      const answer = await page.request.post('/api/water-entries', {
        data: { amount: 8, tap: tappedAt(at, date) },
        headers: newRequest(),
      })

      expect(answer.status()).toBe(201)
      expect(WaterEntry.parse(await answer.json()).loggedAt).toBe(at)
      await page.reload()
      await expect(total(page, '0')).toBeVisible()
    })

    for (const { clock, at, loggedAt } of [
      { clock: 'behind', at: midnight(0) - 60_000, loggedAt: midnight(0) },
      { clock: 'ahead', at: midnight(1) + 60_000, loggedAt: midnight(1) - 1 },
    ]) {
      test(`keeps an entry in the day of its tap when the clock was ${clock}`, async ({ page }) => {
        const date = Temporal.Now.plainDateISO(TIME_ZONE).toString()

        const answer = await page.request.post('/api/water-entries', {
          data: { amount: 8, tap: tappedAt(new Date(at).toISOString(), date) },
          headers: newRequest(),
        })

        expect(WaterEntry.parse(await answer.json()).loggedAt).toBe(
          new Date(loggedAt).toISOString(),
        )
        await page.reload()
        await expect(total(page, '8')).toBeVisible()
      })
    }

    test('saves one entry per tap even with another request id', async ({ page }) => {
      const date = Temporal.Now.plainDateISO(TIME_ZONE).toString()
      const data = { amount: 8, tap: tappedAt(new Date(midnight(0) + 1000).toISOString(), date) }

      const [first, second] = [
        await page.request.post('/api/water-entries', { data, headers: newRequest() }),
        await page.request.post('/api/water-entries', { data, headers: newRequest() }),
      ]

      expect(second.status()).toBe(201)
      expect(WaterEntry.parse(await second.json())).toEqual(WaterEntry.parse(await first.json()))
      await page.reload()
      await expect(rows(page)).toHaveCount(1)
    })

    for (const { problem, tap } of [
      {
        problem: 'a day after tomorrow',
        tap: tappedAt(
          new Date(midnight(2)).toISOString(),
          Temporal.Now.plainDateISO(TIME_ZONE).add({ days: 2 }).toString(),
        ),
      },
      {
        problem: 'an unknown time zone',
        tap: { ...tappedAt(new Date().toISOString(), '2026-12-28'), timeZone: 'Mars/Olympus' },
      },
      {
        problem: 'a day that does not exist',
        tap: tappedAt(new Date().toISOString(), '2026-02-30'),
      },
    ]) {
      test(`answers 400 to a tap with ${problem}`, async ({ page }) => {
        const answer = await page.request.post('/api/water-entries', {
          data: { amount: 8, tap },
          headers: newRequest(),
        })

        expect(answer.status()).toBe(400)
        expect(Problem.parse(await answer.json())).toMatchObject({
          status: 400,
          code: 'invalid_input',
          errors: [{ field: expect.stringMatching(/^tap/) }],
        })
        await page.reload()
        await expect(total(page, '0')).toBeVisible()
      })
    }

    test('repeats the answer to a deletion with the same request id', async ({ page }) => {
      const { id } = await createEntry(page, 8)
      const headers = newRequest()

      for (const attempt of ['first', 'second']) {
        const answer = await page.request.delete(`/api/water-entries/${id}`, { headers })
        expect(answer.status(), attempt).toBe(204)
      }
    })

    test('marks an answer that it repeats', async ({ page }) => {
      const headers = newRequest()

      for (const repeated of [undefined, 'true']) {
        const answer = await page.request.post('/api/water-entries', {
          data: { amount: 8 },
          headers,
        })
        expect(answer.headers()['idempotency-replayed']).toBe(repeated)
      }
    })

    test('accepts a request id again after refusing its first request', async ({ page }) => {
      const headers = newRequest()

      for (const [amount, status] of [
        [0, 400],
        [8, 201],
      ]) {
        const answer = await page.request.post('/api/water-entries', { data: { amount }, headers })
        expect(answer.status()).toBe(status)
      }
    })

    for (const { problem, data, headers, field } of [
      { problem: 'no water', data: { amount: 0 }, headers: newRequest(), field: 'amount' },
      {
        problem: 'too much water',
        data: { amount: 128.1 },
        headers: newRequest(),
        field: 'amount',
      },
      { problem: 'two decimals', data: { amount: 8.25 }, headers: newRequest(), field: 'amount' },
      {
        problem: 'an amount that is text',
        data: { amount: '8' },
        headers: newRequest(),
        field: 'amount',
      },
      {
        problem: 'an unknown field',
        data: { amount: 8, note: 'hi' },
        headers: newRequest(),
        field: 'body',
      },
      {
        problem: 'a body that is not JSON',
        data: Buffer.from('glass'),
        headers: newRequest(),
        field: 'body',
      },
      {
        problem: 'a malformed request id',
        data: { amount: 8 },
        headers: { 'Idempotency-Key': 'glass' },
        field: 'Idempotency-Key',
      },
      { problem: 'no request id', data: { amount: 8 }, headers: {}, field: 'Idempotency-Key' },
    ]) {
      test(`answers 400 to a new entry with ${problem}`, async ({ page }) => {
        const answer = await page.request.post('/api/water-entries', { data, headers })

        expect(answer.status()).toBe(400)
        expect(answer.headers()['content-type']).toBe('application/problem+json')
        expect(Problem.parse(await answer.json())).toMatchObject({
          status: 400,
          code: 'invalid_input',
          errors: [{ field }],
        })
        await page.reload()
        await expect(total(page, '0')).toBeVisible()
      })
    }

    test('answers 400 to an edit with an invalid amount and keeps the entry', async ({ page }) => {
      const { id } = await createEntry(page, 8)

      const answer = await page.request.patch(`/api/water-entries/${id}`, {
        data: { amount: 200 },
        headers: newRequest(),
      })

      expect(answer.status()).toBe(400)
      expect(answer.headers()['content-type']).toBe('application/problem+json')
      expect(Problem.parse(await answer.json())).toMatchObject({
        status: 400,
        code: 'invalid_input',
        errors: [{ field: 'amount' }],
      })
      await page.reload()
      await expect(total(page, '8')).toBeVisible()
    })

    for (const id of ['999999999', 'first']) {
      test(`answers 404 to an edit and a deletion of the unknown entry ${id}`, async ({ page }) => {
        const path = `/api/water-entries/${id}`

        const edit = await page.request.patch(path, { data: { amount: 8 }, headers: newRequest() })
        const deletion = await page.request.delete(path, { headers: newRequest() })

        for (const answer of [edit, deletion]) {
          expect(answer.status()).toBe(404)
          expect(answer.headers()['content-type']).toBe('application/problem+json')
          expect(Problem.parse(await answer.json())).toMatchObject({
            status: 404,
            code: 'not_found',
          })
        }
      })
    }
  })
})
