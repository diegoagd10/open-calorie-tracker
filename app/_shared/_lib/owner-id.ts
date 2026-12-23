import 'server-only'
import { redirect } from 'next/navigation'
import { currentSession } from './current-session'

export const ownerId = async (): Promise<string> => {
  const session = await currentSession()
  if (session === null) redirect('/login')
  return session.user.id
}
