import { execFileSync } from 'node:child_process'
import { defineConfig } from '@playwright/test'

const port = 3200
const installedBrowsers = ['chromium', 'chromium-browser', 'google-chrome-stable', 'google-chrome']

function findInstalledBrowser(): string | undefined {
  for (const name of installedBrowsers) {
    try {
      return execFileSync('which', [name], { encoding: 'utf8' }).trim()
    } catch {
      continue
    }
  }
  return undefined
}

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: true,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    launchOptions: { executablePath: process.env.CHROME_PATH ?? findInstalledBrowser() },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `node_modules/.bin/next start --port ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
