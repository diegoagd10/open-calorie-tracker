import type { Ingredient, Meal } from './api/models'
import type { LocalMoment } from './moment.model'
import type { Totals } from './nutrition.model'

export type LocalMeal = Omit<Meal, 'loggedAt'> & LocalMoment

export type ShownMeal = LocalMoment & {
  name: string | null
  ingredients: Ingredient[]
  totals: Totals
}

export type SavedMeals = { meals: LocalMeal[] }
