import type { WaterEntry } from './water-entry.model'

export type OpenDialog =
  | { name: 'add' }
  | { name: 'edit'; entry: WaterEntry }
  | { name: 'delete'; entry: WaterEntry; outdated: boolean }
