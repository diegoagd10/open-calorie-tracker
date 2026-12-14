import { randomUUID } from 'node:crypto'
import { hash } from '@node-rs/argon2'
import { describe, expect, it, vi } from 'vite-plus/test'
import { convertedWeb } from '../../../../test/converted-web.js'
import { AuthService } from '../../auth.service.js'
import { webSchema } from './schema.js'

vi.mock('@node-rs/argon2', { spy: true })

describe('native web credentials', () => {
  it('issues signed browser credentials for the same owner after registration and login', async () => {
    const { web, database } = await convertedWeb()
    const password = randomUUID()
    const first = await web.signUp({ username: 'Owner', password, confirmPassword: password })
    const second = await web.signIn({ username: 'OWNER', password })
    expect(first.actor).toEqual({ kind: 'web', userId: 1 })
    expect(second?.actor).toEqual(first.actor)
    expect(second?.credential === first.credential).toBe(false)
    const sessions = await database.db.select().from(webSchema.session)
    expect(sessions.length).toBe(2)
    for (const session of [first, second]) {
      const credential = session?.credential ?? ''
      expect(credential.startsWith('oct_web_')).toBe(true)
      expect(sessions.some(({ token }) => credential.startsWith(`oct_web_${token}.`))).toBe(true)
    }
  })

  it.each(['missing', '?'])('does one dummy hash for the absent username %s', async (username) => {
    const { web } = await convertedWeb()
    vi.mocked(hash).mockClear()
    const result = await web.signIn({ username, password: randomUUID() })
    expect(result).toBeNull()
    expect(hash).toHaveBeenCalledTimes(1)
  })
})

describe('native login through the shared attempt limit', () => {
  it('rejects a sixth simultaneous check without charging an infrastructure failure', async () => {
    const { app } = await convertedWeb()
    const auth = app.get(AuthService)
    const signIn = () => auth.login({ username: 'unknown', password: randomUUID() }, '192.0.2.1')
    const offline = new Error('hash unavailable')
    vi.mocked(hash).mockRejectedValueOnce(offline)
    await expect(signIn()).rejects.toMatchObject({ status: 500 })
    const attempts = Array.from({ length: 6 }, signIn)
    const statuses = await Promise.allSettled(attempts)
    expect(
      statuses
        .map((result) =>
          result.status === 'rejected' ? (result.reason as { status: number }).status : 200,
        )
        .sort((a, b) => a - b),
    ).toEqual([401, 401, 401, 401, 423, 429])
    await expect(signIn()).rejects.toMatchObject({ status: 423 })
  })
})
