import type { WaterEntry } from './api/models'
import type { PendingTap } from './pending-tap.model'

export type Drink = Pick<PendingTap, 'amount' | 'container'>

export type WaterTap = PendingTap & {
  entry: WaterEntry | undefined
  listed: boolean
}

export type WaterRow = {
  key: string
  amount: number
  container: WaterEntry['container']
  loggedAt: string
  timeZone: string
  today: boolean
  state: 'saved' | 'saving' | 'not-saved' | 'removed' | 'deleting' | 'not-deleted'
  entry: WaterEntry | undefined
  retry: () => void
  dismiss: () => void
  undo: () => void
}

export type WaterLog = {
  rows: WaterRow[]
  total: number
  add: (drink: Drink) => void
  remove: (entry: WaterEntry) => void
}
