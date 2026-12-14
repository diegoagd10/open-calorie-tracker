import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test'
import { AccessTokens } from '../../../apps/api/src/auth/access-tokens.js'
import { AuthService } from '../../../apps/api/src/auth/auth.service.js'
import { JwtAccess } from '../../../apps/api/src/auth/jwt-access.js'
import { withLegacySessions } from '../../../apps/api/src/auth/web/legacy.js'
import { userIdSchema } from '../../../apps/api/src/auth/policy/actors.js'
import type * as NativeClient from '../../../apps/api/src/auth/web/better-auth/client.js'
import { BetterAuthWebProvider } from '../../../apps/api/src/auth/web/better-auth/provider.js'
import { ManualWebProvider } from '../../../apps/api/src/auth/web/manual-web-provider.js'
import type { WebProvider, WebSession } from '../../../apps/api/src/auth/web/web-provider.js'
import type { AppConfig } from '../../../apps/api/src/config/config.js'
import type { Database } from '../../../apps/api/src/db/database.js'
import { UsersService } from '../../../apps/api/src/users/users.service.js'
import { controlledLogin } from '../../../apps/api/test/controlled-login.js'
import {
  ACCOUNT_LOCK_DURATION_SECONDS,
  MAX_FAILED_ATTEMPTS,
} from '../../../packages/shared/src/auth.ts'
import { replayPlan } from '../../formal-verification/graph.ts'

type Check = {
  password: string
  resolve: (matches: boolean) => void
  reject: (error: Error) => void
}

type Action =
  | 'ArriveWrong'
  | 'ArriveRight'
  | 'RefuseLocked'
  | 'RefuseFull'
  | 'WrongCounted'
  | 'WrongLocks'
  | 'RightConfirmed'
  | 'CheckThrows'
  | 'LockRunsOut'

const { checks, verify } = vi.hoisted(() => {
  const checks: Check[] = []
  const verify = (password: string) =>
    new Promise<boolean>((resolve, reject) => checks.push({ password, resolve, reject }))
  return { checks, verify }
})

vi.mock('../../../apps/api/src/auth/password.js', () => ({
  hashPassword: () => Promise.resolve('hash'),
  verifyPassword: verify,
}))

vi.mock('../../../apps/api/src/auth/web/better-auth/client.js', async (importOriginal) => ({
  ...(await importOriginal<typeof NativeClient>()),
  webClient: () => controlledLogin(verify),
}))

const IP = '203.0.113.1'
const RIGHT = 'right'
const WRONG = 'wrong'

const database = {
  db: {
    select: () => ({
      from: () => ({
        where: () => ({ get: () => Promise.resolve({ id: 1, passwordHash: 'hash' }) }),
      }),
    }),
  },
} as unknown as Database

const config = {
  jwt: {
    secret: new TextEncoder().encode('test-secret-that-is-long-enough-for-hs256'),
    issuer: 'api',
    audience: 'web',
  },
} as AppConfig

const fake: WebProvider = {
  signIn: ({ password }) =>
    new Promise<WebSession | null>((resolve, reject) => {
      const session: WebSession = {
        actor: { kind: 'web', userId: userIdSchema.parse(1) },
        credential: 'test',
      }
      checks.push({ password, resolve: (matches) => resolve(matches ? session : null), reject })
    }),
  signUp: vi.fn(),
  resolve: vi.fn(),
  changePassword: vi.fn(),
  end: vi.fn(),
}

const providers = [
  { name: 'fake', web: fake },
  {
    name: 'Better Auth',
    web: withLegacySessions(
      new BetterAuthWebProvider(database, 'test', new UsersService(database)),
      new JwtAccess(new AccessTokens(config), database),
    ),
  },
  {
    name: 'manual',
    web: new ManualWebProvider(database, new UsersService(database), new AccessTokens(config)),
  },
]

const everyMicrotask = () => new Promise((resolve) => setImmediate(resolve))

const DATABASE_ERROR = new Error('The database is gone')

const statusOf = (login: Promise<unknown>): Promise<number> =>
  login.then(
    () => 200,
    (error: unknown) => {
      if (error === DATABASE_ERROR) return 500
      if (error instanceof Error && 'getStatus' in error) {
        return (error as Error & { getStatus: () => number }).getStatus()
      }
      throw error
    },
  )

const start = (web: WebProvider) => {
  const auth = new AuthService(web)
  const responses = new Map<Check, Promise<number>>()

  const arrive = async (password: string): Promise<string> => {
    const before = checks.length
    const response = statusOf(auth.login({ username: 'ana', password }, IP))
    await everyMicrotask()
    const check = checks.at(-1)
    if (checks.length === before || check === undefined) return `refused ${await response}`
    responses.set(check, response)
    return 'checking'
  }

  const end = async (password: string, settle: (check: Check) => void): Promise<string> => {
    const check = [...responses.keys()].find((candidate) => candidate.password === password)
    if (check === undefined) return `no ${password} check runs`
    const response = responses.get(check)
    responses.delete(check)
    settle(check)
    return String(await response)
  }

  const steps: Record<Action, () => Promise<string>> = {
    ArriveWrong: () => arrive(WRONG),
    ArriveRight: () => arrive(RIGHT),
    RefuseLocked: () => arrive(RIGHT),
    RefuseFull: () => arrive(RIGHT),
    WrongCounted: () => end(WRONG, ({ resolve }) => resolve(false)),
    WrongLocks: () => end(WRONG, ({ resolve }) => resolve(false)),
    RightConfirmed: () => end(RIGHT, ({ resolve }) => resolve(true)),
    CheckThrows: () => end(WRONG, ({ reject }) => reject(DATABASE_ERROR)),
    LockRunsOut: () => {
      vi.setSystemTime(Date.now() + ACCOUNT_LOCK_DURATION_SECONDS * 1000)
      return Promise.resolve('')
    },
  }
  return (action: Action) => steps[action]()
}

const EXPECTED: Record<Action, string> = {
  ArriveWrong: 'checking',
  ArriveRight: 'checking',
  RefuseLocked: 'refused 423',
  RefuseFull: 'refused 429',
  WrongCounted: '401',
  WrongLocks: '423',
  RightConfirmed: '200',
  CheckThrows: '500',
  LockRunsOut: '',
}

const graph = process.env['STATE_GRAPH']
if (graph === undefined) throw new Error('Run check.ts, which makes the state graph')
const { paths, steps: stepCount } = replayPlan(readFileSync(graph, 'utf8'))

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }))
afterEach(() => vi.useRealTimers())

it.each(providers)(
  'AuthService.login answers every step using the $name provider',
  async ({ name, web }) => {
    expect(paths.length).toBeGreaterThan(0)
    for (const path of paths) {
      checks.length = 0
      const take = start(web)
      const answers: string[] = []
      const actions = path.map(({ action }) => action as Action)
      for (const action of actions) answers.push(`${action}: ${await take(action)}`)
      expect(answers).toEqual(actions.map((action) => `${action}: ${EXPECTED[action]}`))
    }
    console.log(
      `Replayed ${stepCount} steps of the model on AuthService.login with the ${name} provider`,
    )
  },
)

const MAX_MICROTASKS = 20

const microtasks = async (count: number) => {
  for (let tick = 0; tick < count; tick++) await Promise.resolve()
}

const loginOn = (auth: AuthService, password: string) =>
  statusOf(auth.login({ username: 'ana', password }, IP))

it.each(providers)('starts no more $name checks than the limit in one tick', async ({ web }) => {
  checks.length = 0
  const auth = new AuthService(web)
  for (let sent = 0; sent < MAX_FAILED_ATTEMPTS * 2; sent++) void loginOn(auth, WRONG)
  await everyMicrotask()
  expect(checks).toHaveLength(MAX_FAILED_ATTEMPTS)
})

it.each(providers)(
  'starts no $name check at any microtask after the last wrong password',
  async ({ web }) => {
    for (let ticks = 0; ticks <= MAX_MICROTASKS; ticks++) {
      checks.length = 0
      const auth = new AuthService(web)
      for (let sent = 0; sent < MAX_FAILED_ATTEMPTS; sent++) void loginOn(auth, WRONG)
      await everyMicrotask()
      for (const { resolve } of [...checks].slice(1)) resolve(false)
      await everyMicrotask()
      checks[0]?.resolve(false)
      await microtasks(ticks)
      const late = loginOn(auth, RIGHT)
      await everyMicrotask()
      expect({ ticks, checks: checks.length }).toEqual({ ticks, checks: MAX_FAILED_ATTEMPTS })
      expect([423, 429]).toContain(await late)
    }
  },
)
