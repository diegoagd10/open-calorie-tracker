import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { expect, request } from '@playwright/test'
import type { SeparateApp } from './separate-app.model'
import { serverClockAhead } from './server-clock'

const PORT = 3203
export const SEPARATE_APP_URL = `http://localhost:${PORT}`

export const startSeparateApp = async (
  databaseFile: string,
  publicUrl: string = '',
  setupCode: string = '',
  minutesAhead: number = 0,
  hermesDashboard: string = '',
): Promise<SeparateApp> => {
  const url = SEPARATE_APP_URL
  const database = `file:${databaseFile}`
  const server = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'start', '--port', String(PORT)],
    {
      env: {
        ...process.env,
        DATABASE_URL: database,
        BETTER_AUTH_URL: publicUrl,
        HERMES_DASHBOARD_URL: hermesDashboard,
        SETUP_CODE: setupCode,
        ...(minutesAhead > 0 && serverClockAhead(minutesAhead)),
      },
    },
  )
  const output: string[] = []
  for (const stream of [server.stdout, server.stderr]) {
    stream.setEncoding('utf8').on('data', (text: string) => output.push(text))
  }
  const stopped = once(server, 'exit')
  const client = await request.newContext()
  await expect(async () => {
    expect((await client.get(url)).ok()).toBe(true)
  }).toPass({ timeout: 20_000 })
  await client.dispose()

  return {
    url,
    database,
    logs: () => output.join(''),
    [Symbol.asyncDispose]: async () => {
      server.kill()
      await stopped
    },
  }
}
