import type { MessageResponse } from '../../../_shared/_lib/message-response.model'
import { currentSession } from '../../../_shared/_lib/current-session'

export async function GET(): Promise<Response> {
  if ((await currentSession()) === null) {
    return Response.json({ message: 'Sign in first' } satisfies MessageResponse, { status: 401 })
  }
  return Response.json({ message: 'Hello, world!' } satisfies MessageResponse)
}
