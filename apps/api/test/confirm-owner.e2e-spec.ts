import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { AuthService } from '../src/auth/auth.service.js'
import { WebProvider, type WebSession } from '../src/auth/web/web-provider.js'
import { Database } from '../src/db/database.js'
import { createTestApp, type TestApp } from './app.js'

describe('confirm the owner for a delegated connection', () => {
  let app: TestApp
  let web: WebProvider
  let auth: AuthService
  let original: WebSession
  const owner = { username: 'Maria', password: randomUUID() }
  const ip = '127.0.0.3'
  const sessions = async () => app.get(Database).db.all(sql`SELECT id FROM ba_session ORDER BY id`)
  beforeEach(async () => {
    app = await createTestApp()
    web = app.get(WebProvider)
    auth = app.get(AuthService)
    original = await web.signUp({ ...owner, confirmPassword: owner.password })
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    await app.close()
  })

  it('returns only the verified id and leaves the existing browser login intact', async () => {
    const before = await sessions()
    expect(before).toHaveLength(1)
    expect(await auth.confirmOwner(owner, ip)).toBe(original.actor.userId)
    expect(await sessions()).toEqual(before)
    expect(await auth.hasSession(original.credential)).toBe(true)
  })

  it('charges bad passwords to the same username and IP as ordinary login', async () => {
    const bad = { username: 'maria', password: randomUUID() }
    for (let attempt = 1; attempt <= 4; attempt++) {
      await expect(auth.login(bad, ip)).rejects.toMatchObject({ status: 401 })
    }
    await expect(auth.confirmOwner({ ...owner, password: bad.password }, ip)).rejects.toMatchObject(
      { status: 423 },
    )
    await expect(auth.login(owner, ip)).rejects.toMatchObject({ status: 423 })
    expect(await auth.confirmOwner(owner, '127.0.0.4')).toBe(original.actor.userId)
    expect(await sessions()).toHaveLength(1)
  })

  it('never approves if ending the temporary session fails, even after successful cleanup', async () => {
    const before = await sessions()
    const end = vi.spyOn(web, 'end').mockRejectedValueOnce(new Error('interrupted'))
    await expect(auth.confirmOwner(owner, ip)).rejects.toMatchObject({ status: 500 })
    expect(end).toHaveBeenCalledTimes(2)
    expect(await sessions()).toEqual(before)
  })
})
