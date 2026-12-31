import { randomBytes } from 'node:crypto'
import { cimd } from '@better-auth/cimd'
import { mcp } from '@better-auth/mcp'
import { passkey } from '@better-auth/passkey'
import { type Auth, APIError, betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { constantTimeEqual } from 'better-auth/crypto'
import { jwt, oneTimeToken } from 'better-auth/plugins'
import { eq } from 'drizzle-orm'
import type { AuthService } from './auth.model'
import { database } from './database'
import type { LibSQLDatabase } from 'drizzle-orm/libsql'
import { createEntryCode, hashEntryCode } from './entry-code'
import { lazy } from './lazy'
import { mcpUrl, readAppDocument } from './outside-apps'
import { SCOPES } from './outside-scopes'
import { registrationAccess } from './registration-access'
import * as schema from './schema'

const SESSION_LIFETIME_SECONDS = 30 * 24 * 60 * 60
const ENTRY_CODE_LIFETIME_MINUTES = 30
const OWNER = { name: 'Owner', email: 'owner@open-calorie-tracker.invalid' }

const LOCAL_BASE_URL = { allowedHosts: ['localhost', 'localhost:*'], protocol: 'http' as const }

const accountExistsIn = async (db: LibSQLDatabase<typeof schema>): Promise<boolean> =>
  (await db.select({ id: schema.user.id }).from(schema.user).limit(1)).length > 0

const requireOpenRegistration = async (
  db: LibSQLDatabase<typeof schema>,
  setupCode: string,
): Promise<void> => {
  if (await accountExistsIn(db))
    throw new APIError('FORBIDDEN', { message: 'The account already exists. Sign in instead.' })
  const access = registrationAccess()
  if (
    access === 'closed' ||
    (access === 'setup-code' && !constantTimeEqual(setupCode, process.env.SETUP_CODE ?? ''))
  )
    throw new APIError('FORBIDDEN', { message: 'The setup code is missing or wrong.' })
}

export const auth = lazy(async (): Promise<AuthService> => {
  const db = await database()
  let secret = process.env.BETTER_AUTH_SECRET
  if (!secret) {
    await db
      .insert(schema.instance)
      .values({ id: 1, authSecret: randomBytes(32).toString('base64url') })
      .onConflictDoNothing()
    const [row] = await db.select().from(schema.instance).where(eq(schema.instance.id, 1))
    if (!row) throw new Error('Missing instance configuration')
    secret = row.authSecret
  }

  const url = process.env.BETTER_AUTH_URL || undefined
  const resource = mcpUrl()
  return betterAuth({
    baseURL: url ?? LOCAL_BASE_URL,
    secret,
    database: drizzleAdapter(db, { provider: 'sqlite', schema, transaction: true }),
    disabledPaths: ['/token', '/passkey/delete-passkey'],
    session: { expiresIn: SESSION_LIFETIME_SECONDS },
    advanced: { defaultCookieAttributes: { secure: true, sameSite: 'strict' } },
    plugins: [
      passkey({
        rpID: url ? new URL(url).hostname : 'localhost',
        rpName: 'Open Calorie Tracker',
        authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
        registration: {
          requireSession: false,
          resolveUser: async ({ ctx }) => {
            await requireOpenRegistration(db, ctx.headers?.get('x-setup-code') ?? '')
            return { id: randomBytes(16).toString('base64url'), name: OWNER.name }
          },
          afterVerification: async ({ ctx }) => {
            if (ctx.context.session !== null) return
            await requireOpenRegistration(db, ctx.headers?.get('x-setup-code') ?? '')
            const owner = await ctx.context.internalAdapter.createUser(OWNER, { method: 'passkey' })
            return { userId: owner.id }
          },
        },
      }),
      oneTimeToken({
        expiresIn: ENTRY_CODE_LIFETIME_MINUTES,
        generateToken: async () => createEntryCode(),
        storeToken: { type: 'custom-hasher', hash: hashEntryCode },
      }),
      ...(resource
        ? [
            jwt({ disableSettingJwtHeader: true }),
            mcp({
              resource,
              loginPage: '/login',
              consentPage: '/connect',
              scopes: [...SCOPES, 'offline_access'],
              allowDynamicClientRegistration: true,
              allowUnauthenticatedClientRegistration: true,
              clientRegistrationDefaultApplicationType: 'infer',
            }),
            cimd({
              fetchClientMetadataResource: readAppDocument,
              metadataProfile: 'mcp-2026-07-28',
            }),
          ]
        : []),
    ],
  })
})

export const accountExists = async (): Promise<boolean> => accountExistsIn(await database())

export const sessionFor = async (headers: Headers): Promise<Auth['$Infer']['Session'] | null> =>
  (await auth()).api.getSession({ headers })
