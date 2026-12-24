import type { NextRequest } from 'next/server'
import type { deleteWaterEntryResponse, updateWaterEntryResponse } from '../../../_lib/api/client'
import { WaterEntry, WaterEntryEdit } from '../../../_lib/api/models'
import {
  invalidInput,
  notFound,
  privateChange,
  readBody,
} from '../../../../_shared/_lib/private-route'
import { itemId } from '../../../_lib/item-id'
import { removeWaterEntry, updateWaterEntry } from '../../../_lib/water-entries'

const NOT_FOUND = 'This entry or container does not exist'
const DAY_MS = 24 * 60 * 60 * 1000

const entryId = async ({ params }: RouteContext<'/api/water-entries/[id]'>): Promise<number> =>
  itemId((await params).id)

export async function PATCH(
  request: NextRequest,
  context: RouteContext<'/api/water-entries/[id]'>,
): Promise<Response> {
  return privateChange<updateWaterEntryResponse>(async (userId) => {
    const { input, refusal } = await readBody(request, WaterEntryEdit)
    if (refusal) return refusal
    if (Object.keys(input).length === 0)
      return invalidInput([{ field: 'body', detail: 'Send what changes' }])
    if (input.loggedAt !== undefined && new Date(input.loggedAt).getTime() > Date.now() + DAY_MS)
      return invalidInput([{ field: 'loggedAt', detail: 'Send a day that has begun' }])
    const entry = await updateWaterEntry(userId, await entryId(context), input)
    return entry ? { status: 200, data: entry } : notFound(NOT_FOUND)
  }, WaterEntry)
}

export async function DELETE(
  _request: NextRequest,
  context: RouteContext<'/api/water-entries/[id]'>,
): Promise<Response> {
  return privateChange<deleteWaterEntryResponse>(async (userId) =>
    (await removeWaterEntry(userId, await entryId(context)))
      ? { status: 204, data: undefined }
      : notFound(NOT_FOUND),
  )
}
