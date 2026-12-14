import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { InternalServerErrorException } from '@nestjs/common'
import { hash, verify } from '@node-rs/argon2'
import {
  ACCESS_TOKEN_TTL_SECONDS,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  USERNAME_MAX_LENGTH,
} from '@open-calorie-tracker/shared'
import { betterAuth } from 'better-auth'
import { bearer, username } from 'better-auth/plugins'
import type { Database } from '../../../db/database.js'
import { userIdSchema } from '../../policy/actors.js'
import { WEB_PREFIX, type WebSession } from '../web-provider.js'
import { webSchema } from './schema.js'

const ARGON2ID = 2
const ARGON2_VERSION_19 = 1

const configuredAuth = (database: Database, secret: string) =>
  betterAuth({
    baseURL: 'https://oct.invalid',
    secret,
    logger: { disabled: true },
    database: drizzleAdapter(database.db, {
      provider: 'sqlite',
      schema: webSchema,
      transaction: true,
    }),
    advanced: { database: { generateId: 'serial' } },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      password: {
        hash: (password) =>
          hash(password, {
            algorithm: ARGON2ID,
            version: ARGON2_VERSION_19,
            memoryCost: 19_456,
            timeCost: 2,
            parallelism: 1,
            outputLen: 32,
          }),
        verify: ({ hash: phc, password }) => verify(phc, password),
      },
    },
    session: {
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      disableSessionRefresh: true,
      cookieCache: { enabled: false },
    },
    plugins: [
      bearer({ requireSignature: true }),
      username({
        minUsernameLength: 1,
        maxUsernameLength: USERNAME_MAX_LENGTH,
        usernameValidator: () => true,
      }),
    ],
  })

export const webMaintenance = async (database: Database, secret: string) => {
  const { adapter, password } = await configuredAuth(database, secret).$context
  return { adapter, password }
}

export const webClient = (database: Database, secret: string) => {
  const { api } = configuredAuth(database, secret)
  return {
    signUpEmail: api.signUpEmail,
    signInUsername: api.signInUsername,
    getSession: api.getSession,
    signOut: api.signOut,
    changePassword: api.changePassword,
  }
}

export type WebClient = ReturnType<typeof webClient>

export const webSession = (id: string, credential: string): WebSession => {
  const userId = userIdSchema.parse(Number(id))
  if (String(userId) !== id) throw new InternalServerErrorException()
  return { actor: { kind: 'web', userId }, credential }
}

export const issuedSession = ({
  headers,
  response,
}: {
  headers: Headers
  response: { user: { id: string }; token: string | null }
}): WebSession => {
  const signed = headers.get('set-auth-token')
  if (!signed || signed === response.token) throw new InternalServerErrorException()
  return webSession(response.user.id, WEB_PREFIX + signed)
}
