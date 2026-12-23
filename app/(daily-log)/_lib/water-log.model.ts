import type { WaterEntry } from './api/models'

export type WaterTap = {
  requestId: string
  amount: number
  loggedAt: string
  failed: boolean
  entry: WaterEntry | undefined
  listed: boolean
}

export type WaterRemoval = {
  id: number
  requestId: string
  timer: number
  state: 'waiting' | 'deleting' | 'failed'
}

export type WaterRow = {
  key: string
  amount: number
  loggedAt: string
  state: 'saved' | 'saving' | 'not-saved' | 'removed' | 'deleting' | 'not-deleted'
  entry: WaterEntry | undefined
  retry: () => void
  dismiss: () => void
  undo: () => void
}

export type WaterLog = {
  rows: WaterRow[]
  soFar: number[]
  total: number
  add: (amount: number) => void
  remove: (id: number) => void
}
