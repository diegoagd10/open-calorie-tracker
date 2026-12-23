import { headers } from 'next/headers'
import { answerOnce } from './answer-once'
import type { Answer, ApiAnswer } from './api-answer.model'
import { currentSession } from './current-session'
import type { MessageResponse } from './message-response.model'

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i

export const refuse = <Status extends 400 | 401 | 404>(
  status: Status,
  message: string,
): { status: Status; data: MessageResponse } => ({ status, data: { message } })

const respond = ({ status, data }: ApiAnswer): Response =>
  status === 204 ? new Response(null, { status }) : Response.json(data, { status })

export const privateChange = async <Contract extends ApiAnswer>(
  answer: (userId: string) => Promise<Answer<Contract>>,
): Promise<Response> => {
  const session = await currentSession()
  if (session === null) return respond(refuse(401, 'Sign in first'))
  const requestId = (await headers()).get('Idempotency-Key')
  if (requestId === null || !UUID.test(requestId))
    return respond(refuse(400, 'Send an Idempotency-Key header with a UUID'))
  const userId = session.user.id
  return answerOnce(`${userId} ${requestId}`, async () => respond(await answer(userId)))
}
