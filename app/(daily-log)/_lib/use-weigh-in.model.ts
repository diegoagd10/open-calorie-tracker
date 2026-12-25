import type { FoodMessage } from './food-changes.model'

export type WeighInToday = { messages: FoodMessage[]; save: (weight: number) => void }
