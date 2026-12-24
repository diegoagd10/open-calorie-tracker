import { createWaterEntry, findWaterEntries } from '../app/(daily-log)/_lib/water-entries.ts'
import { addWater, deleteWater, editWater } from '../app/(daily-log)/_lib/water-requests.ts'
import { database } from '../app/_shared/_lib/database.ts'
import { waterEntry } from '../app/_shared/_lib/schema.ts'
import { dayRange } from '../app/(daily-log)/_lib/day-range.ts'
import { letTimePass, setClock } from './clock.ts'
import { succeeds } from './network.ts'
import type { Scenario } from './scenario.model.ts'
import { owner } from './stand-ins.ts'

const AMOUNTS = [10, 12] as const

const TIMES = ['2026-12-28T08:00:00.000Z', '2026-12-28T09:00:00.000Z'] as const

const BEFORE_MIDNIGHT = '2026-12-28T23:59:00Z'
const DAY = { date: '2026-12-28', timeZone: 'UTC' }
const LONGER_THAN_ANSWERS_ARE_KEPT = 11

const savedAmounts = async (): Promise<number[]> => {
  const db = await database()
  return (await db.select().from(waterEntry)).map(({ amount }) => amount)
}

export const scenarios: Scenario[] = [
  {
    name: 'Edit dialog',
    rule: 'when it closes, the entry has the amount and the time it showed',
    run: async (choose, presses) => {
      setClock(BEFORE_MIDNIGHT)
      const { id } = await createWaterEntry(owner.id, { amount: 8 })
      const requestId = crypto.randomUUID()
      for (let press = 1; press <= presses; press++) {
        const amount = choose('type', AMOUNTS)
        const loggedAt = choose('time', TIMES)
        if (!(await succeeds(editWater(requestId, id, { amount, loggedAt })))) continue
        const db = await database()
        const [saved] = await db.select().from(waterEntry)
        return saved?.amount === amount && saved.loggedAt.toISOString() === loggedAt
          ? undefined
          : `The dialog showed ${amount} at ${loggedAt}, and the log has ${saved?.amount} at ${saved?.loggedAt.toISOString()}`
      }
      return undefined
    },
  },
  {
    name: 'Quick tap and Retry',
    rule: 'when the row says saved, the log has that entry once, in the day of the tap',
    run: async (choose, presses) => {
      setClock(BEFORE_MIDNIGHT)
      const requestId = crypto.randomUUID()
      const tap = { at: new Date().toISOString(), ...DAY }
      const { start, end } = dayRange(DAY)
      for (let press = 1; press <= presses; press++) {
        if (await succeeds(addWater(requestId, { amount: 8, tap }))) {
          const saved = (await findWaterEntries(owner.id, { start, end })).map(
            ({ amount }) => amount,
          )
          return saved.length === 1 && (await savedAmounts()).length === 1
            ? undefined
            : `The row says saved, and its day has ${saved.join(', ') || 'nothing'}`
        }
        const db = await database()
        const [listed] = await db.select().from(waterEntry)
        if (listed && choose('delete the entry in the log', [false, true]))
          await succeeds(deleteWater(crypto.randomUUID(), listed.id))
        if (new Date() < end && choose('midnight passes before the next press', [false, true]))
          letTimePass(LONGER_THAN_ANSWERS_ARE_KEPT)
      }
      return undefined
    },
  },
  {
    name: 'Delete and Retry',
    rule: 'when the row goes away, the entry is not in the log',
    run: async (_, presses) => {
      setClock(BEFORE_MIDNIGHT)
      const { id } = await createWaterEntry(owner.id, { amount: 8 })
      const requestId = crypto.randomUUID()
      for (let press = 1; press <= presses; press++) {
        if (await succeeds(deleteWater(requestId, id)))
          return (await savedAmounts()).length
            ? 'The row went away and the log keeps it'
            : undefined
      }
      return undefined
    },
  },
]
