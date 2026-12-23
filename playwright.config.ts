import { execFileSync } from 'node:child_process'
import { defineConfig } from '@playwright/test'

const port = 3200
const brokenDatabasePort = 3202
const database = 'e2e.sqlite'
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

const executablePath = process.env.CHROME_PATH ?? findInstalledBrowser()

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: true,
  retries: 0,
  workers: 1,
  reporter: 'list',
  projects: [
    { name: 'registration', testMatch: 'registration.spec.ts' },
    { name: 'app', testIgnore: 'registration.spec.ts', dependencies: ['registration'] },
  ],
  use: {
    baseURL: `http://localhost:${port}`,
    launchOptions: executablePath === undefined ? {} : { executablePath },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: `rm -f ${database} && node_modules/.bin/next start --port ${port}`,
      env: { DATABASE_URL: `file:${database}` },
      url: `http://localhost:${port}`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `node_modules/.bin/next start --port ${brokenDatabasePort}`,
      env: { DATABASE_URL: 'file:/dev/null/sqlite.db' },
      port: brokenDatabasePort,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
})
