import { eq } from 'drizzle-orm'
import { currentSession } from '../../../_shared/_lib/current-session'
import { database } from '../../../_shared/_lib/database'
import { task } from '../../../_shared/_lib/schema'
import { TaskInput } from '../../_lib/task.model'

export async function GET(): Promise<Response> {
  const session = await currentSession()
  if (!session) return Response.json({ message: 'Sign in first' }, { status: 401 })
  const db = await database()
  const rows = await db
    .select({ title: task.title })
    .from(task)
    .where(eq(task.userId, session.user.id))
    .orderBy(task.id)
  return Response.json(rows)
}

export async function POST(request: Request): Promise<Response> {
  const session = await currentSession()
  if (!session) return Response.json({ message: 'Sign in first' }, { status: 401 })
  if (
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
  )
    return Response.json({ message: 'Expected JSON' }, { status: 415 })
  const input = TaskInput.safeParse(await request.json().catch(() => null))
  if (!input.success) return Response.json({ message: 'Invalid task' }, { status: 400 })
  const db = await database()
  await db.insert(task).values({ ...input.data, userId: session.user.id })
  return Response.json(input.data, { status: 201 })
}
