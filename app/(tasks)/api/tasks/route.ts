import type { MessageResponse } from '../../../_shared/_lib/message-response.model'
import { TaskResponse } from '../../_lib/task-response.model'
import { eq } from 'drizzle-orm'
import { currentSession } from '../../../_shared/_lib/current-session'
import { database } from '../../../_shared/_lib/database'
import { task } from '../../../_shared/_lib/schema'
import { TaskInput } from '../../_lib/task.model'

export async function GET(): Promise<Response> {
  const session = await currentSession()
  if (!session)
    return Response.json({ message: 'Sign in first' } satisfies MessageResponse, { status: 401 })
  const db = await database()
  const rows = await db
    .select({ title: task.title })
    .from(task)
    .where(eq(task.userId, session.user.id))
    .orderBy(task.id)
  return Response.json(TaskResponse.parse({ tasks: rows }) satisfies TaskResponse)
}

export async function POST(request: Request): Promise<Response> {
  const session = await currentSession()
  if (!session)
    return Response.json({ message: 'Sign in first' } satisfies MessageResponse, { status: 401 })
  if (
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
  )
    return Response.json({ message: 'Expected JSON' } satisfies MessageResponse, { status: 415 })
  let input: TaskInput
  try {
    input = TaskInput.parse(await request.json())
  } catch {
    return Response.json({ message: 'Invalid task' } satisfies MessageResponse, { status: 400 })
  }
  input.title = input.title.trim()
  if (!input.title || input.title.length > 160)
    return Response.json({ message: 'Invalid task' } satisfies MessageResponse, { status: 400 })
  const db = await database()
  await db.insert(task).values({ ...input, userId: session.user.id })
  return Response.json(input satisfies TaskInput, { status: 201 })
}
