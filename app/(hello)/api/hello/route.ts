import { currentUser } from '../../../_shared/session-cookie'

export async function GET() {
  if ((await currentUser()) === undefined) {
    return Response.json({ message: 'Log in first' }, { status: 401 })
  }
  return Response.json({ message: 'Hello, world!' })
}
