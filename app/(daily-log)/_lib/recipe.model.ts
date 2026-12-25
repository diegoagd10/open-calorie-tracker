import type { Ingredient } from './api/models'

export type Recipe = { id: string; name: string; ingredients: Ingredient[] }
