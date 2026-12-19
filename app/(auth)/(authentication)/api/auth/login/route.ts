import { jsonError, readJsonObject } from '../../../../../_shared/http/responses'
import { authenticate } from '../../../_lib/credentials'

export async function POST(request: Request) {
  const body = await readJsonObject(request)
  if (!body || typeof body.email !== 'string' || typeof body.password !== 'string') {
    return jsonError(400, 'Expected a JSON body with string "email" and "password"')
  }

  const user = authenticate(body.email, body.password)
  if (!user) return jsonError(401, 'Invalid email or password')

  return Response.json({ user, role: user.role })
}
