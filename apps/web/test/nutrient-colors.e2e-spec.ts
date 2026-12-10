import { NUTRIENTS } from '@open-calorie-tracker/shared'
import { type Browser, chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test'
import { openPage } from './browser'
import { SEEDED } from './fixtures'

const colorsIn = async (browser: Browser, colorScheme: 'dark' | 'light') => {
  const { context, page } = await openPage(browser, { colorScheme })
  await page.goto(`${SEEDED.webUrl}/login`)
  const colors = await page.evaluate(
    (keys) =>
      keys.map((key) =>
        getComputedStyle(document.documentElement).getPropertyValue(`--${key}`).trim(),
      ),
    NUTRIENTS.map(({ key }) => key),
  )
  await context.close()
  return colors
}

describe('Nutrient colors (e2e)', () => {
  let browser: Browser

  beforeAll(async () => {
    browser = await chromium.launch()
  })

  afterAll(async () => {
    await browser.close()
  })

  it('gives every nutrient its own color in the dark theme and in the light theme', async () => {
    const dark = await colorsIn(browser, 'dark')
    const light = await colorsIn(browser, 'light')

    NUTRIENTS.forEach(({ key }, index) => {
      expect(dark[index], `--${key} in the dark theme of globals.css`).toMatch(/\S/)
      expect(light[index], `--${key} in the light theme of globals.css`).toMatch(/\S/)
      expect(light[index], `--${key} in the light theme of globals.css`).not.toBe(dark[index])
    })
  })
})
