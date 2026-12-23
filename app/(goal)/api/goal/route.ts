import type { MessageResponse } from '../../../_shared/_lib/message-response.model'
import { GoalResponse } from '../../_lib/goal-response.model'
import { eq } from 'drizzle-orm'
import { currentSession } from '../../../_shared/_lib/current-session'
import { database } from '../../../_shared/_lib/database'
import { user } from '../../../_shared/_lib/schema'
import { GoalInput } from '../../_lib/goal.model'

export async function GET(): Promise<Response> {
  const session = await currentSession()
  if (!session)
    return Response.json({ message: 'Sign in first' } satisfies MessageResponse, { status: 401 })
  const db = await database()
  const [goal] = await db
    .select({ targetGrams: user.targetGrams })
    .from(user)
    .where(eq(user.id, session.user.id))
  return goal
    ? Response.json(GoalResponse.parse(goal) satisfies GoalResponse)
    : Response.json({ message: 'Account not found' } satisfies MessageResponse, { status: 404 })
}

export async function PUT(request: Request): Promise<Response> {
  const session = await currentSession()
  if (!session)
    return Response.json({ message: 'Sign in first' } satisfies MessageResponse, { status: 401 })
  if (
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
  )
    return Response.json({ message: 'Expected JSON' } satisfies MessageResponse, { status: 415 })
  let input: GoalInput
  try {
    input = GoalInput.parse(await request.json())
  } catch {
    return Response.json({ message: 'Invalid goal' } satisfies MessageResponse, { status: 400 })
  }
  if (!Number.isInteger(input.targetGrams) || input.targetGrams < 1 || input.targetGrams > 1000000)
    return Response.json({ message: 'Invalid goal' } satisfies MessageResponse, { status: 400 })
  const db = await database()
  const [goal] = await db
    .update(user)
    .set(input)
    .where(eq(user.id, session.user.id))
    .returning({ targetGrams: user.targetGrams })
  return goal
    ? Response.json(GoalResponse.parse(goal) satisfies GoalResponse)
    : Response.json({ message: 'Account not found' } satisfies MessageResponse, { status: 404 })
}
