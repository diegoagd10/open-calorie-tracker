import type { MessageResponse } from './message-response.model'
import { currentSession } from './current-session'

export const refuse = (status: 400 | 401 | 404, message: string): Response =>
  Response.json({ message } satisfies MessageResponse, { status })

export const privateRoute = async (
  answer: (userId: string) => Promise<Response>,
): Promise<Response> => {
  const session = await currentSession()
  return session === null ? refuse(401, 'Sign in first') : answer(session.user.id)
}
