import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import {
  SESSION_COOKIE,
  SESSION_COOKIE_OPTIONS,
  SESSION_LIFETIME_SECONDS,
  closeSession,
  openSession,
  sessionUser,
} from './sessions'

export const sessionToken = async () => (await cookies()).get(SESSION_COOKIE)?.value

export const currentUser = async () => sessionUser(await sessionToken())

export const requireUser = async () => {
  const user = await currentUser()
  if (user === undefined) redirect('/login')
  return user
}

export const startSession = async (userId: number | bigint) => {
  ;(await cookies()).set(SESSION_COOKIE, openSession(userId), {
    ...SESSION_COOKIE_OPTIONS,
    maxAge: SESSION_LIFETIME_SECONDS,
  })
}

export const endSession = async () => {
  closeSession(await sessionToken())
  ;(await cookies()).set(SESSION_COOKIE, '', { ...SESSION_COOKIE_OPTIONS, maxAge: 0 })
}
