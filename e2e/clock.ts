import type { Page } from '@playwright/test'

export const installClock = async (page: Page, time: number = Date.now()): Promise<void> => {
  await page.clock.install({ time })
  await page.addInitScript(() => {
    if (window.top && window.top !== window) {
      const { setTimeout } = window.top
      Object.assign(window, { setTimeout })
    }
  })
}
