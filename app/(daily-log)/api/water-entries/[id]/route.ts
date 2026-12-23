import type { NextRequest } from 'next/server'
import { privateRoute, refuse } from '../../../../_shared/_lib/private-route'
import { WATER_AMOUNT_MESSAGE, isWaterAmount } from '../../../_lib/water'
import { removeWaterEntry, updateWaterEntry } from '../../../_lib/water-entries'
import { WaterEntryEdit } from '../../../_lib/water-entry-edit.model'
import type { WaterEntry } from '../../../_lib/water-entry.model'

const NOT_FOUND = 'This entry does not exist'

const entryId = async ({ params }: RouteContext<'/api/water-entries/[id]'>): Promise<number> => {
  const { id } = await params
  return /^\d{1,15}$/.test(id) ? Number(id) : 0
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext<'/api/water-entries/[id]'>,
): Promise<Response> {
  return privateRoute(async (userId) => {
    let input: WaterEntryEdit
    try {
      input = WaterEntryEdit.parse(await request.json())
    } catch {
      return refuse(400, 'Send an amount')
    }
    if (!isWaterAmount(input.amount)) return refuse(400, WATER_AMOUNT_MESSAGE)
    const entry = await updateWaterEntry(userId, await entryId(context), input.amount)
    return entry ? Response.json(entry satisfies WaterEntry) : refuse(404, NOT_FOUND)
  })
}

export async function DELETE(
  _request: NextRequest,
  context: RouteContext<'/api/water-entries/[id]'>,
): Promise<Response> {
  return privateRoute(async (userId) =>
    (await removeWaterEntry(userId, await entryId(context)))
      ? new Response(null, { status: 204 })
      : refuse(404, NOT_FOUND),
  )
}
