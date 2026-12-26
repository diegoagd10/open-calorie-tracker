import { expect, type Page } from '@playwright/test'

export const TIME_ZONE = 'America/Chicago'
export const DAY_MS = 24 * 60 * 60 * 1000

export const midnight = (daysAhead: number): number =>
  Temporal.Now.plainDateISO(TIME_ZONE).add({ days: daysAhead }).toZonedDateTime(TIME_ZONE)
    .epochMilliseconds

export const installClock = async (page: Page, time: number = Date.now()): Promise<void> => {
  await page.clock.install({ time })
  await page.addInitScript(() => {
    if (window.top && window.top !== window) {
      const { setTimeout } = window.top
      Object.assign(window, { setTimeout })
    }
  })
}

export const openDeviceOnAnotherDay = async (
  page: Page,
  days: number,
  timeZone: string,
): Promise<Page> => {
  const { cookies, origins } = await page.context().storageState()
  const context = await page
    .context()
    .browser()
    ?.newContext({
      baseURL: new URL(page.url()).origin,
      timezoneId: timeZone,
      storageState: { origins, cookies: cookies.filter(({ name }) => !name.includes('today')) },
    })
  if (!context) throw new Error('The browser is closed')
  const device = await context.newPage()
  const time = Date.now() + days * DAY_MS
  await installClock(device, time)
  await device.goto('/')
  const day = new Intl.DateTimeFormat('en-CA', { timeZone }).format(time)
  await expect(device.locator(`time[datetime="${day}"]`)).toBeVisible()
  return device
}
