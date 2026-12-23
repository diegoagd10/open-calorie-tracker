import { createWaterEntry } from '../app/(daily-log)/_lib/water-entries.ts'
import { addWater, deleteWater, editWater } from '../app/(daily-log)/_lib/water-requests.ts'
import { database } from '../app/_shared/_lib/database.ts'
import { waterEntry } from '../app/_shared/_lib/schema.ts'
import { succeeds } from './network.ts'
import type { Scenario } from './scenario.model.ts'
import { owner } from './stand-ins.ts'

const AMOUNTS = [10, 12] as const

const savedAmounts = async (): Promise<number[]> => {
  const db = await database()
  return (await db.select().from(waterEntry)).map(({ amount }) => amount)
}

const dialogProblem = async (shown: number, closed: boolean): Promise<string | undefined> => {
  const saved = await savedAmounts()
  if (saved.length > 1) return `One dialog saved ${saved.length} entries: ${saved.join(', ')}`
  if (closed && saved[0] !== shown)
    return `The dialog closed as saved with ${shown}, and the log has ${saved.join(', ') || 'nothing'}`
  return undefined
}

export const scenarios: Scenario[] = [
  {
    name: 'Add dialog',
    rule: 'when it closes, the log has one entry with the amount it showed',
    run: async (choose, presses) => {
      const requestId = crypto.randomUUID()
      for (let press = 1; press <= presses; press++) {
        const amount = choose('type', AMOUNTS)
        const closed = await succeeds(addWater(requestId, amount))
        const problem = await dialogProblem(amount, closed)
        if (problem || closed) return problem
      }
      return undefined
    },
  },
  {
    name: 'Edit dialog',
    rule: 'when it closes, the entry has the amount it showed',
    run: async (choose, presses) => {
      const { id } = await createWaterEntry(owner.id, { amount: 8 })
      const requestId = crypto.randomUUID()
      for (let press = 1; press <= presses; press++) {
        const amount = choose('type', AMOUNTS)
        const closed = await succeeds(editWater(requestId, id, amount))
        const problem = await dialogProblem(amount, closed)
        if (problem || closed) return problem
      }
      return undefined
    },
  },
  {
    name: 'Quick tap and Retry',
    rule: 'when the row says saved, the log has that entry once',
    run: async (choose, presses) => {
      const requestId = crypto.randomUUID()
      for (let press = 1; press <= presses; press++) {
        if (await succeeds(addWater(requestId, 8))) {
          const saved = await savedAmounts()
          return saved.length === 1
            ? undefined
            : `The row says saved, and the log has ${saved.join(', ') || 'nothing'}`
        }
        const db = await database()
        const [listed] = await db.select().from(waterEntry)
        if (listed && choose('delete the entry in the log', [false, true]))
          await succeeds(deleteWater(crypto.randomUUID(), listed.id))
      }
      return undefined
    },
  },
  {
    name: 'Delete and Retry',
    rule: 'when the row goes away, the entry is not in the log',
    run: async (_, presses) => {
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
