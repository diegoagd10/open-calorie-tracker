import type { NextRequest } from 'next/server'
import { notFound, privateChange } from '../../../../_shared/_lib/private-route'
import type { deleteMealResponse } from '../../../_lib/api/client'
import { removeMeal } from '../../../_lib/meals'

export async function DELETE(
  _request: NextRequest,
  { params }: RouteContext<'/api/meals/[id]'>,
): Promise<Response> {
  return privateChange<deleteMealResponse>(async (userId) =>
    (await removeMeal(userId, (await params).id))
      ? { status: 204, data: undefined }
      : notFound('This meal does not exist'),
  )
}
