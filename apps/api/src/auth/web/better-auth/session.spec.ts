import {
  ACCESS_TOKEN_TTL_SECONDS,
  INCORRECT_CURRENT_PASSWORD_MESSAGE,
} from '@open-calorie-tracker/shared'
import { verify } from '@node-rs/argon2'
import { sql } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { describe, expect, it, vi } from 'vite-plus/test'
import { convertedWeb, createConvertedApp } from '../../../../test/converted-web.js'
import { AuthService } from '../../auth.service.js'
import { previousHash } from '../../../../test/bridge-database.js'
import { webSchema } from './schema.js'

const username = 'ana'
const password = randomUUID()
const input = { username, password, confirmPassword: password }

describe('native browser sessions', () => {
  it('requires the web prefix and the signature issued for this session', async () => {
    const { web, database } = await convertedWeb()
    const created = await web.signUp(input)
    const signed = await web.signIn(input)
    if (!signed) throw new Error('Login failed')
    const current = await web.resolve(signed.credential)
    expect(current?.actor).toEqual(created.actor)
    expect(current?.credential === signed.credential).toBe(true)

    const rows = await database.db.select().from(webSchema.session)
    expect(rows).toHaveLength(2)
    for (const { token } of rows) {
      expect(await web.resolve(token)).toBeNull()
      expect(await web.resolve(`oct_web_${token}`)).toBeNull()
    }
    expect(await web.resolve(signed.credential.slice('oct_web_'.length))).toBeNull()
  })

  it('expires at exactly 30 days even when read just before the deadline', async () => {
    const { web } = await convertedWeb()
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const expiresAt = Date.now() + ACCESS_TOKEN_TTL_SECONDS * 1000
      const session = await web.signUp(input)
      vi.setSystemTime(expiresAt - 1)
      expect((await web.resolve(session.credential))?.actor).toEqual(session.actor)
      vi.setSystemTime(expiresAt)
      expect(await web.resolve(session.credential)).toBeNull()
      vi.setSystemTime(expiresAt + 1)
      expect(await web.resolve(session.credential)).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('reports an undeleted session and lets the caller retry without closing another session', async () => {
    const { app, database, web } = await convertedWeb()
    const auth = app.get(AuthService)
    const { credential } = await web.signUp(input)
    const other = await auth.login(input, '192.0.2.1')
    await database.db.run(sql`
      CREATE TRIGGER block_logout BEFORE DELETE ON ba_session
      BEGIN SELECT RAISE(ABORT, 'unavailable'); END
    `)

    await expect(auth.logout(credential)).rejects.toMatchObject({ status: 500 })
    expect(await auth.hasSession(credential)).toBe(true)
    await database.db.run(sql`DROP TRIGGER block_logout`)
    await auth.logout(credential)
    await auth.logout(credential)

    expect(await auth.hasSession(credential)).toBe(false)
    expect(await auth.hasSession(other.accessToken)).toBe(true)
    expect(await database.db.select().from(webSchema.session)).toHaveLength(1)
  })

  it('keeps a failed session read distinct from an anonymous request', async () => {
    const { web, database } = await convertedWeb()
    const { credential } = await web.signUp(input)
    await database.db.run(sql`ALTER TABLE ba_session RENAME TO unavailable_sessions`)

    await expect(web.resolve(credential)).rejects.toMatchObject({ status: 500 })
  })
})

describe('native password changes', () => {
  it('verifies the previous Argon2id hash byte for byte and keeps the new hash across a restart', async () => {
    const { app, web, config, database } = await convertedWeb()
    const { credential } = await web.signUp(input)
    const previous = `Ａ${randomUUID()}`
    const original = await previousHash(previous)
    await database.db.update(webSchema.account).set({ password: original })
    const stored = async () => {
      const [row] = await database.db.select().from(webSchema.account)
      if (!row?.password) throw new Error('Missing password hash')
      return row.password
    }

    const current = await web.signIn({ username, password: previous })
    if (!current) throw new Error('The previous hash did not authenticate')
    expect(await web.signIn({ username, password: previous.normalize('NFKC') })).toBeNull()
    expect((await stored()) === original).toBe(true)
    const auth = app.get(AuthService)
    const next = `Ｂ${randomUUID()}`
    const change = (currentPassword: string) =>
      auth.changePassword(current, { currentPassword, newPassword: next, confirmPassword: next })
    await expect(change(previous.normalize('NFKC'))).rejects.toMatchObject({
      status: 403,
      message: INCORRECT_CURRENT_PASSWORD_MESSAGE,
    })
    await change(previous)
    const updated = await stored()
    expect(updated.startsWith('$argon2id$v=19$m=19456,t=2,p=1$')).toBe(true)
    expect(await verify(updated, next)).toBe(true)

    await app.close()
    const restarted = await createConvertedApp(config)
    try {
      const restored = restarted.get(AuthService)
      const login = (candidate: string) =>
        restored.login({ username, password: candidate }, '192.0.2.2')
      await expect(login(previous)).rejects.toMatchObject({ status: 401 })
      await expect(login(next.normalize('NFKC'))).rejects.toMatchObject({ status: 401 })
      expect(await restored.hasSession((await login(next)).accessToken)).toBe(true)
      expect(await restored.hasSession(credential)).toBe(true)
      expect(await restored.hasSession(current.credential)).toBe(true)
    } finally {
      await restarted.close()
    }
  })

  it('keeps the password unchanged and reports storage failures', async () => {
    const { web, database } = await convertedWeb()
    const session = await web.signUp(input)
    const next = randomUUID()
    await database.db.run(sql`
      CREATE TRIGGER block_change BEFORE UPDATE ON ba_account
      BEGIN SELECT RAISE(ABORT, 'unavailable'); END
    `)

    await expect(
      web.changePassword(session, {
        currentPassword: password,
        newPassword: next,
        confirmPassword: next,
      }),
    ).rejects.toMatchObject({ status: 500 })
    expect((await web.signIn(input))?.actor).toEqual(session.actor)
    expect(await web.signIn({ username, password: next })).toBeNull()
  })
})
