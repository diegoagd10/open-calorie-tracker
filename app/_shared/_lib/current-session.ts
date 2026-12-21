import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { sessionFor } from './auth'

export const currentSession = async () => sessionFor(await headers())

export const requireSession = async () => {
  const session = await currentSession()
  if (session === null) redirect('/login')
  return session
}
