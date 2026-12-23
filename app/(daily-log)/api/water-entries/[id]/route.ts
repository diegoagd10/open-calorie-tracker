import type { NextRequest } from 'next/server'
import type { deleteWaterEntryResponse, updateWaterEntryResponse } from '../../../_lib/api/client'
import { WaterEntryEdit } from '../../../_lib/api/models'
import { privateChange, refuse } from '../../../../_shared/_lib/private-route'
import { WATER_AMOUNT_MESSAGE } from '../../../_lib/water'
import { removeWaterEntry, updateWaterEntry } from '../../../_lib/water-entries'

const NOT_FOUND = 'This entry does not exist'

const entryId = async ({ params }: RouteContext<'/api/water-entries/[id]'>): Promise<number> => {
  const { id } = await params
  return /^\d{1,15}$/.test(id) ? Number(id) : 0
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext<'/api/water-entries/[id]'>,
): Promise<Response> {
  return privateChange<updateWaterEntryResponse>(async (userId) => {
    let input: WaterEntryEdit
    try {
      input = WaterEntryEdit.parse(await request.json())
    } catch {
      return refuse(400, WATER_AMOUNT_MESSAGE)
    }
    const entry = await updateWaterEntry(userId, await entryId(context), input.amount)
    return entry ? { status: 200, data: entry } : refuse(404, NOT_FOUND)
  })
}

export async function DELETE(
  _request: NextRequest,
  context: RouteContext<'/api/water-entries/[id]'>,
): Promise<Response> {
  return privateChange<deleteWaterEntryResponse>(async (userId) =>
    (await removeWaterEntry(userId, await entryId(context)))
      ? { status: 204, data: undefined }
      : refuse(404, NOT_FOUND),
  )
}
