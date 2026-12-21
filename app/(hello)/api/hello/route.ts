import { currentSession } from '../../../_shared/_lib/current-session'

export async function GET() {
  if ((await currentSession()) === null) {
    return Response.json({ message: 'Sign in first' }, { status: 401 })
  }
  return Response.json({ message: 'Hello, world!' })
}
