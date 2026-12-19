import { jsonError } from '../../../../../_shared/http/responses'
import { isRole, roles } from '../../../../_shared/roles'
import { permissionsFor } from '../../../_lib/permissions'

export function GET(request: Request) {
  const role = new URL(request.url).searchParams.get('role')
  if (!isRole(role)) {
    return jsonError(400, `Unknown role "${role ?? ''}", expected one of: ${roles.join(', ')}`)
  }

  return Response.json({ role, permissions: permissionsFor(role) })
}
