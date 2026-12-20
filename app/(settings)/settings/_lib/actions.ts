'use server'

import { endSession } from '../../../_shared/session-cookie'

export async function logOut(): Promise<{ ok: true }> {
  await endSession()
  return { ok: true }
}
