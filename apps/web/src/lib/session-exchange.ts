import { loginResponseSchema } from '@open-calorie-tracker/shared'
import { headers } from 'next/headers'
import { startSession } from './session'

export type SessionResult = { ok: true } | { ok: false; status: number }

const BAD_GATEWAY = { ok: false, status: 502 } as const

export const clientIp = async () => (await headers()).get('x-forwarded-for') ?? ''

export const exchangeForSession = async (
  send: () => Promise<Response>,
  forwardedStatuses: ReadonlySet<number>,
): Promise<SessionResult> => {
  let upstream: Response
  try {
    upstream = await send()
  } catch {
    return BAD_GATEWAY
  }
  if (forwardedStatuses.has(upstream.status)) return { ok: false, status: upstream.status }
  if (!upstream.ok) return BAD_GATEWAY
  const token = loginResponseSchema.safeParse(await upstream.json().catch(() => undefined))
  if (!token.success) return BAD_GATEWAY
  await startSession(token.data.accessToken)
  return { ok: true }
}
