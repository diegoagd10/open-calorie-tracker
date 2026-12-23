import type { NextRequest } from 'next/server'
import type { createWaterEntryResponse } from '../../_lib/api/client'
import { NewWaterEntry, WaterEntry } from '../../_lib/api/models'
import { invalidInput, privateChange, readBody } from '../../../_shared/_lib/private-route'
import { logTap } from '../../_lib/water-entries'

export async function POST(request: NextRequest): Promise<Response> {
  return privateChange<createWaterEntryResponse>(async (userId) => {
    const { input, refusal } = await readBody(request, NewWaterEntry)
    if (refusal) return refusal
    const entry = await logTap(userId, input)
    return entry
      ? { status: 201, data: entry }
      : invalidInput([{ field: 'tap', detail: 'Send a known time zone and a day that has begun' }])
  }, WaterEntry)
}
