'use server'

import { logout } from '@/clients/auth'
import { endSession, sessionToken } from '@/lib/session'

export async function logOut(): Promise<{ confirmed: boolean }> {
  const token = await sessionToken()
  await endSession()
  return { confirmed: token === undefined || (await logout(token)) }
}
