import { type LoginInput, sessionResponseSchema } from '@open-calorie-tracker/shared'
import { bearer, post, send } from './http'

export const login = (input: LoginInput, clientIp: string) => post('/v1/login', input, clientIp)

const SESSION_TIMEOUT_MS = 5_000

const sessionOptions = (token: string | undefined) => ({
  headers: token ? bearer(token) : {},
  signal: AbortSignal.timeout(SESSION_TIMEOUT_MS),
})

export const fetchSession = async (token: string | undefined) => {
  try {
    const response = await send('GET', '/v1/session', sessionOptions(token))
    if (response.status === 401) return 'anonymous'
    if (!response.ok) return undefined
    return sessionResponseSchema.parse(await response.json()).state
  } catch {
    return undefined
  }
}

export const logout = async (token: string) => {
  try {
    const response = await send('POST', '/v1/logout', sessionOptions(token))
    return response.status === 204
  } catch {
    return false
  }
}
