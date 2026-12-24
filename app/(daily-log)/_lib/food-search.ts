import type { Ingredient } from './api/models'
import { Quantity } from './api/models'

const MOST_SHOWN = 5

const named = (foods: Ingredient[], text: string): Ingredient[] =>
  foods.filter(({ name }) => name.toLowerCase().includes(text)).slice(0, MOST_SHOWN)

export const searchFoods = (foods: Ingredient[], typed: string): Ingredient[] => {
  const text = typed.trim().toLowerCase()
  const found = named(foods, text)
  const [, amount = '', name = ''] = /^(\d+(?:[.,]\d+)?)\s+(.+)$/.exec(text) ?? []
  const quantity = Quantity.safeParse(Number(amount.replace(',', '.'))).data
  if (found.length || quantity === undefined) return found
  return named(foods, name).map((food) => ({ ...food, quantity }))
}
