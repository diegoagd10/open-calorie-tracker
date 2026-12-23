import type { WaterEntry } from './water-entry.model'

export type WaterLog = {
  entries: WaterEntry[] | undefined
  failed: boolean
  reload: () => void
  saved: (entry: WaterEntry) => void
  removed: (id: number) => void
}
