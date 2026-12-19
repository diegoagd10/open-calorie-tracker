'use server'

import { loginSchema } from '@open-calorie-tracker/shared'
import { login } from '@/clients/auth'
import { type SessionResult, clientIp, exchangeForSession } from '@/lib/session-exchange'

const FORWARDED_STATUSES = new Set([400, 401, 423, 429])

export async function logIn(input: unknown): Promise<SessionResult> {
  const parsed = loginSchema.safeParse(input)
  if (!parsed.success) return { ok: false, status: 400 }
  const ip = await clientIp()
  return exchangeForSession(() => login(parsed.data, ip), FORWARDED_STATUSES)
}
