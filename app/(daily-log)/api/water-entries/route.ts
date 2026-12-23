import type { NextRequest } from 'next/server'
import type { createWaterEntryResponse } from '../../_lib/api/client'
import { NewWaterEntry, WaterEntry } from '../../_lib/api/models'
import { privateChange, readBody } from '../../../_shared/_lib/private-route'
import { createWaterEntry } from '../../_lib/water-entries'

export async function POST(request: NextRequest): Promise<Response> {
  return privateChange<createWaterEntryResponse>(async (userId) => {
    const { input, refusal } = await readBody(request, NewWaterEntry)
    if (refusal) return refusal
    return { status: 201, data: await createWaterEntry(userId, input) }
  }, WaterEntry)
}
