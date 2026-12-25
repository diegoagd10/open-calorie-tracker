import type { FoodMessage } from './food-changes.model'

export type ShownWeighIn = { date: string; weight: number; state: 'saving' | 'saved' | 'failed' }

export type WeighInToday = { messages: FoodMessage[]; save: (weight: number) => void }
