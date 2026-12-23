import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { expect, request } from '@playwright/test'
import type { SeparateApp } from './separate-app.model'

const PORT = 3203
export const SEPARATE_APP_URL = `http://localhost:${PORT}`

export const startSeparateApp = async (
  databaseFile: string,
  publicUrl: string = '',
): Promise<SeparateApp> => {
  const url = SEPARATE_APP_URL
  const database = `file:${databaseFile}`
  const server = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'start', '--port', String(PORT)],
    {
      env: { ...process.env, DATABASE_URL: database, BETTER_AUTH_URL: publicUrl },
      stdio: 'ignore',
    },
  )
  const stopped = once(server, 'exit')
  const client = await request.newContext()
  await expect(async () => {
    expect((await client.get(url)).ok()).toBe(true)
  }).toPass({ timeout: 20_000 })
  await client.dispose()

  return {
    url,
    database,
    [Symbol.asyncDispose]: async () => {
      server.kill()
      await stopped
    },
  }
}
