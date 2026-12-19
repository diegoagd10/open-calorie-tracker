'use server'

import { registerSchema } from '@open-calorie-tracker/shared'
import { register } from '@/clients/users'
import { type SessionResult, clientIp, exchangeForSession } from '@/lib/session-exchange'

const FORWARDED_STATUSES = new Set([400, 409, 429])

export async function signUp(input: unknown): Promise<SessionResult> {
  const parsed = registerSchema.safeParse(input)
  if (!parsed.success) return { ok: false, status: 400 }
  const ip = await clientIp()
  return exchangeForSession(() => register(parsed.data, ip), FORWARDED_STATUSES)
}
