import { randomBytes } from 'node:crypto'
import { passkey } from '@better-auth/passkey'
import { type Auth, APIError, betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { eq } from 'drizzle-orm'
import type { AuthService } from './auth.model'
import { database } from './database'
import type { LibSQLDatabase } from 'drizzle-orm/libsql'
import * as schema from './schema'

const SESSION_LIFETIME_SECONDS = 30 * 24 * 60 * 60
const OWNER = { name: 'Owner', email: 'owner@open-calorie-tracker.invalid' }

const configuredSecret = async (db: LibSQLDatabase<typeof schema>): Promise<string> => {
  if (process.env.BETTER_AUTH_SECRET) return process.env.BETTER_AUTH_SECRET
  await db
    .insert(schema.instance)
    .values({ id: 1, authSecret: randomBytes(32).toString('base64url') })
    .onConflictDoNothing()
  const [row] = await db.select().from(schema.instance).where(eq(schema.instance.id, 1))
  if (!row) throw new Error('Missing instance configuration')
  return row.authSecret
}

const LOCAL_BASE_URL = { allowedHosts: ['localhost', 'localhost:*'], protocol: 'http' as const }

const publicUrl = (): string | undefined => process.env.BETTER_AUTH_URL || undefined

const passkeyDomain = (): string => {
  const url = publicUrl()
  return url ? new URL(url).hostname : 'localhost'
}

const accountExistsIn = async (db: LibSQLDatabase<typeof schema>): Promise<boolean> =>
  (await db.select({ id: schema.user.id }).from(schema.user).limit(1)).length > 0

const onlyAccountClosed = (): APIError =>
  new APIError('FORBIDDEN', { message: 'The account already exists. Sign in instead.' })

const create = async (): Promise<AuthService> => {
  const db = await database()
  return betterAuth({
    baseURL: publicUrl() ?? LOCAL_BASE_URL,
    secret: await configuredSecret(db),
    database: drizzleAdapter(db, { provider: 'sqlite', schema, transaction: true }),
    session: { expiresIn: SESSION_LIFETIME_SECONDS },
    advanced: { defaultCookieAttributes: { secure: true, sameSite: 'strict' } },
    plugins: [
      passkey({
        rpID: passkeyDomain(),
        rpName: 'Open Calorie Tracker',
        authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
        registration: {
          requireSession: false,
          resolveUser: async () => {
            if (await accountExistsIn(db)) throw onlyAccountClosed()
            return { id: randomBytes(16).toString('base64url'), name: OWNER.name }
          },
          afterVerification: async ({ ctx }) => {
            if (ctx.context.session !== null) return
            if (await accountExistsIn(db)) throw onlyAccountClosed()
            const owner = await ctx.context.internalAdapter.createUser(OWNER, { method: 'passkey' })
            return { userId: owner.id }
          },
        },
      }),
    ],
  })
}

let creating: Promise<AuthService> | undefined

export const auth = (): Promise<AuthService> => {
  creating ??= create()
  return creating
}

export const accountExists = async (): Promise<boolean> => accountExistsIn(await database())

export const sessionFor = async (headers: Headers): Promise<Auth['$Infer']['Session'] | null> =>
  (await auth()).api.getSession({ headers })
