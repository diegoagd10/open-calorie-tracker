import * as Sentry from '@sentry/nextjs'
import { headers } from 'next/headers'
import type { ZodType } from 'zod'
import { answerOnce } from './answer-once'
import type { Answer, AnswerModel, ApiAnswer } from './api-answer.model'
import { Problem } from './api/models'
import type { InvalidInputResponse, NotFoundResponse } from './api/models'
import { currentSession } from './current-session'
import { GENERIC_ERROR_MESSAGE } from './messages'

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i

const respond = ({ status, data }: ApiAnswer): Response =>
  status === 204
    ? new Response(null, { status })
    : Response.json(data, {
        status,
        headers: { 'Content-Type': `application/${status < 400 ? '' : 'problem+'}json` },
      })

const problemResponse = (data: Problem): Response => respond({ status: data.status, data })

export const signedOutResponse = (): Response =>
  problemResponse({ status: 401, code: 'signed_out', detail: 'Sign in first' })

export const unexpectedResponse = (error: unknown): Response => {
  console.error(error)
  Sentry.captureException(error)
  return problemResponse({ status: 500, code: 'unexpected', detail: GENERIC_ERROR_MESSAGE })
}

export const invalidInput = (
  errors: InvalidInputResponse['errors'],
): { status: 400; data: InvalidInputResponse } => ({
  status: 400,
  data: { status: 400, code: 'invalid_input', detail: 'Some of the input is not valid', errors },
})

export const readBody = async <Input>(
  request: Request,
  model: ZodType<Input>,
): Promise<
  { input: Input; refusal?: never } | { input?: never; refusal: ReturnType<typeof invalidInput> }
> => {
  const body: unknown = await request.json().catch(() => undefined)
  const { data, error } = model.safeParse(body)
  if (!error) return { input: data }
  const errors = error.issues.map(({ path, message }) => ({
    field: path.join('.') || 'body',
    detail: body === undefined ? 'Send valid JSON' : message,
  }))
  return { refusal: invalidInput(errors) }
}

export const notFound = (detail: string): { status: 404; data: NotFoundResponse } => ({
  status: 404,
  data: { status: 404, code: 'not_found', detail },
})

export const privateChange = async <Contract extends ApiAnswer>(
  answer: (userId: string) => Promise<Answer<Contract>>,
  ...[model]: AnswerModel<Contract>
): Promise<Response> => {
  try {
    const session = await currentSession()
    if (session === null) return signedOutResponse()
    const requestId = (await headers()).get('Idempotency-Key')
    if (requestId === null || !UUID.test(requestId))
      return respond(invalidInput([{ field: 'Idempotency-Key', detail: 'Send a UUID' }]))
    const userId = session.user.id
    return await answerOnce(`${userId} ${requestId}`, async () => {
      const { status, data } = await answer(userId)
      const contract = status < 400 ? model : Problem
      return respond({ status, data: contract?.parse(data) })
    })
  } catch (error) {
    return unexpectedResponse(error)
  }
}
