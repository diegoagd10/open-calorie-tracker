import { randomUUID } from 'node:crypto'
import { describe, expect, it, vi } from 'vite-plus/test'
import { AuthService } from '../auth.service.js'
import { userIdSchema } from '../policy/actors.js'
import type { WebProvider, WebSession } from './web-provider.js'

const login = { username: 'Ana', password: randomUUID() }
const change = { currentPassword: login.password, newPassword: randomUUID() }
const input = { ...change, confirmPassword: change.newPassword }
const session = (id: number): WebSession => ({
  actor: { kind: 'web', userId: userIdSchema.parse(id) },
  credential: randomUUID(),
})
const provider = () => ({
  signUp: vi.fn<WebProvider['signUp']>(),
  signIn: vi.fn<WebProvider['signIn']>(),
  resolve: vi.fn<WebProvider['resolve']>(),
  changePassword: vi.fn<WebProvider['changePassword']>(),
  end: vi.fn<WebProvider['end']>(),
})

describe('web provider coordination', () => {
  it('returns only the provider credential from registration and login', async () => {
    const web = provider()
    const registered = session(1)
    const signedIn = session(1)
    web.signUp.mockResolvedValue(registered)
    web.signIn.mockResolvedValue(signedIn)
    const auth = new AuthService(web)

    const registration = await auth.register({ ...login, confirmPassword: login.password })
    expect(registration).toEqual({ accessToken: registered.credential })
    expect(await auth.login(login, '127.0.0.1')).toEqual({ accessToken: signedIn.credential })
  })

  it('releases a failed provider call without consuming a password attempt', async () => {
    const web = provider()
    const offline = new Error('offline')
    web.signIn.mockRejectedValueOnce(offline).mockResolvedValue(null)
    const auth = new AuthService(web)
    const attempt = () => auth.login(login, '127.0.0.1')

    await expect(attempt()).rejects.toBe(offline)
    for (const status of [401, 401, 401, 401, 423, 423]) {
      await expect(attempt()).rejects.toMatchObject({ status })
    }
    expect(web.signIn).toHaveBeenCalledTimes(6)
  })

  it('queues password changes by owner across sessions and continues after a failure', async () => {
    const web = provider()
    let rejectFirst: ((reason: Error) => void) | undefined
    const pending = new Promise<void>((_, reject) => {
      rejectFirst = reject
    })
    const changes = web.changePassword
    changes.mockReturnValueOnce(pending).mockResolvedValue(undefined)
    const auth = new AuthService(web)
    const owner = session(1)
    const anotherSession = session(1)
    const otherOwner = session(2)

    const first = auth.changePassword(owner, input)
    const retry = auth.changePassword(anotherSession, input)
    const results = Promise.allSettled([first, retry])
    await auth.changePassword(otherOwner, input)
    expect(changes.mock.calls.map(([s]) => s)).toEqual([owner, otherOwner])

    const offline = new Error('offline')
    if (!rejectFirst) throw new Error('Missing pending change')
    rejectFirst(offline)
    expect(await results).toEqual([
      { status: 'rejected', reason: offline },
      { status: 'fulfilled', value: undefined },
    ])
    expect(changes.mock.calls.map(([s]) => s)).toEqual([owner, otherOwner, anotherSession])
  })

  it('ends only the session that the provider resolved, even on repeated logout', async () => {
    const web = provider()
    const auth = new AuthService(web)
    const current = session(1)
    const other = session(1)
    const open = new Map([current, other].map((entry) => [entry.credential, entry]))
    web.resolve.mockImplementation(async (credential) => open.get(credential) ?? null)
    web.end.mockImplementation(async (active) => {
      open.delete(active.credential)
    })

    await auth.logout(current.credential)
    await auth.logout(current.credential)
    await auth.logout(undefined)

    expect(await auth.hasSession(current.credential)).toBe(false)
    expect(await auth.hasSession(other.credential)).toBe(true)
    expect(web.end).toHaveBeenCalledTimes(1)
  })

  it('reports a session store failure when closing the current session', async () => {
    const web = provider()
    const current = session(1)
    const offline = new Error('offline')
    web.resolve.mockResolvedValue(current)
    web.end.mockRejectedValue(offline)
    const auth = new AuthService(web)

    await expect(auth.logout(current.credential)).rejects.toBe(offline)
  })
})
