import type { NextRequest } from 'next/server'
import type { createWaterEntryResponse } from '../../_lib/api/client'
import { NewWaterEntry } from '../../_lib/api/models'
import { privateChange, refuse } from '../../../_shared/_lib/private-route'
import { WATER_AMOUNT_MESSAGE } from '../../_lib/water'
import { createWaterEntry } from '../../_lib/water-entries'

export async function POST(request: NextRequest): Promise<Response> {
  return privateChange<createWaterEntryResponse>(async (userId) => {
    let input: NewWaterEntry
    try {
      input = NewWaterEntry.parse(await request.json())
    } catch {
      return refuse(400, WATER_AMOUNT_MESSAGE)
    }
    return { status: 201, data: await createWaterEntry(userId, input) }
  })
}
