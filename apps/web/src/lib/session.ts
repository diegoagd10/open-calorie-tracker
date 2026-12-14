import { ACCESS_TOKEN_TTL_SECONDS } from '@open-calorie-tracker/shared'
import { cookies } from 'next/headers'

export const ACCESS_TOKEN_COOKIE = 'access_token'

const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: '/',
} as const

export const startSession = async (accessToken: string) => {
  ;(await cookies()).set(ACCESS_TOKEN_COOKIE, accessToken, {
    ...SESSION_COOKIE_OPTIONS,
    maxAge: ACCESS_TOKEN_TTL_SECONDS,
  })
}

export const endSession = async () => {
  ;(await cookies()).set(ACCESS_TOKEN_COOKIE, '', { ...SESSION_COOKIE_OPTIONS, maxAge: 0 })
}

export const sessionToken = async () => (await cookies()).get(ACCESS_TOKEN_COOKIE)?.value
