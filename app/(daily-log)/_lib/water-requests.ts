import { MessageResponse } from '../../_shared/_lib/message-response.model'
import type { Day } from './day.model'
import type { NewWaterEntry } from './new-water-entry.model'
import { WaterEntries } from './water-entries.model'
import type { WaterEntryEdit } from './water-entry-edit.model'
import { WaterEntry } from './water-entry.model'

const URL = '/api/water-entries'

const send = async (
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: NewWaterEntry | WaterEntryEdit,
): Promise<Response> => {
  const response = await fetch(path, {
    method,
    ...(body && { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
  })
  if (response.status === 401) window.location.replace('/login')
  const alreadyDeleted = method === 'DELETE' && response.status === 404
  if (!response.ok && !alreadyDeleted) {
    throw new Error(MessageResponse.parse(await response.json()).message)
  }
  return response
}

export const loadWater = async (day: Day): Promise<WaterEntry[]> => {
  const response = await send('GET', `${URL}?${new URLSearchParams(day)}`)
  return WaterEntries.parse(await response.json()).entries
}

export const addWater = async (entry: NewWaterEntry): Promise<WaterEntry> => {
  const response = await send('POST', URL, entry)
  return WaterEntry.parse(await response.json())
}

export const editWater = async (id: number, amount: number): Promise<WaterEntry> => {
  const response = await send('PATCH', `${URL}/${id}`, { amount })
  return WaterEntry.parse(await response.json())
}

export const deleteWater = async (id: number): Promise<void> => {
  await send('DELETE', `${URL}/${id}`)
}
