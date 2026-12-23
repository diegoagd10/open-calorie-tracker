import { eq } from 'drizzle-orm'
import { currentSession } from '../../../_shared/_lib/current-session'
import { database } from '../../../_shared/_lib/database'
import { user } from '../../../_shared/_lib/schema'
import { GoalInput } from '../../_lib/goal.model'

export async function GET(): Promise<Response> {
  const session = await currentSession()
  if (!session) return Response.json({ message: 'Sign in first' }, { status: 401 })
  const db = await database()
  const [goal] = await db
    .select({ targetGrams: user.targetGrams })
    .from(user)
    .where(eq(user.id, session.user.id))
  return Response.json(goal)
}

export async function PUT(request: Request): Promise<Response> {
  const session = await currentSession()
  if (!session) return Response.json({ message: 'Sign in first' }, { status: 401 })
  if (
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
  )
    return Response.json({ message: 'Expected JSON' }, { status: 415 })
  const input = GoalInput.safeParse(await request.json().catch(() => null))
  if (!input.success) return Response.json({ message: 'Invalid goal' }, { status: 400 })
  const db = await database()
  const [goal] = await db
    .update(user)
    .set(input.data)
    .where(eq(user.id, session.user.id))
    .returning({ targetGrams: user.targetGrams })
  return Response.json(goal)
}
