import type { NextRequest } from 'next/server'
import { privateRoute, refuse } from '../../../_shared/_lib/private-route'
import { dayRange } from '../../_lib/day-range'
import { NewWaterEntry } from '../../_lib/new-water-entry.model'
import { WATER_AMOUNT_MESSAGE, isWaterAmount } from '../../_lib/water'
import { createWaterEntry, findWaterEntries } from '../../_lib/water-entries'
import type { WaterEntries } from '../../_lib/water-entries.model'
import type { WaterEntry } from '../../_lib/water-entry.model'

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i

export async function GET(request: NextRequest): Promise<Response> {
  return privateRoute(async (userId) => {
    const { searchParams } = request.nextUrl
    const range = dayRange({
      date: searchParams.get('date') ?? '',
      timeZone: searchParams.get('timeZone') ?? '',
    })
    if (!range) return refuse(400, 'Send a real date and an IANA time zone')
    const entries = await findWaterEntries(userId, range)
    return Response.json({ entries } satisfies WaterEntries)
  })
}

export async function POST(request: NextRequest): Promise<Response> {
  return privateRoute(async (userId) => {
    let input: NewWaterEntry
    try {
      input = NewWaterEntry.parse(await request.json())
    } catch {
      return refuse(400, 'Send an amount and a request id')
    }
    if (!isWaterAmount(input.amount)) return refuse(400, WATER_AMOUNT_MESSAGE)
    if (!UUID.test(input.requestId)) return refuse(400, 'The request id must be a UUID')
    const entry = await createWaterEntry(userId, input)
    return Response.json(entry satisfies WaterEntry, { status: 201 })
  })
}
