import { logout } from '@/clients/auth'
import { endSession, sessionToken } from '@/lib/session'
import { status } from '../relay'

export async function POST() {
  const token = await sessionToken()
  await endSession()
  if (token === undefined || (await logout(token))) return status(204)
  return Response.json({ confirmed: false })
}
