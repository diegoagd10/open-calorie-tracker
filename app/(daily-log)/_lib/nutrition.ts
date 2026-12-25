import type { DailyGoal } from '../../_shared/_lib/daily-goal.model'
import type { Ingredient, MealIngredient } from './api/models'
import type {
  BoxFood,
  GoalText,
  Measure,
  MeasureText,
  NutrientText,
  Totals,
} from './nutrition.model'

const LOCALE = 'en-US'

export const NUTRIENTS: MeasureText[] = [
  { measure: 'protein', label: 'Protein', unit: 'g', tone: 'protein' },
  { measure: 'carbohydrate', label: 'Carbs', unit: 'g', tone: 'carbs' },
  { measure: 'fat', label: 'Fat', unit: 'g', tone: 'fat' },
  { measure: 'fiber', label: 'Fiber', unit: 'g', tone: 'fiber' },
  { measure: 'sugar', label: 'Sugar', unit: 'g', tone: 'sugar' },
  { measure: 'sodium', label: 'Sodium', unit: 'mg', tone: 'sodium' },
]

const hundredths = (value: number): number => Math.round(value * 100)

const totalOf = (ingredients: Ingredient[], measure: Measure): number =>
  ingredients.reduce(
    (sum, ingredient) =>
      sum + hundredths(ingredient.quantity) * hundredths(ingredient[measure] ?? 0),
    0,
  ) / 10_000

export const formatTotal = (ingredients: Ingredient[], measure: Measure): string =>
  new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 }).format(totalOf(ingredients, measure))

export const formatServings = ({
  quantity,
  servingSize,
}: Pick<Ingredient, 'quantity' | 'servingSize'>): string =>
  `${new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 }).format(quantity)} × ${servingSize}`

export const nutrientsOf = (ingredients: Ingredient[]): NutrientText[] =>
  NUTRIENTS.map((nutrient) => ({
    ...nutrient,
    value: formatTotal(ingredients, nutrient.measure),
  }))

export const boxOf = (ingredients: MealIngredient[]): BoxFood[] =>
  ingredients.map((ingredient) => ({
    key: ingredient.id,
    name: ingredient.name,
    calories: totalOf([ingredient], 'calories'),
  }))

export const progressOf = (
  ingredients: Ingredient[],
  measure: Measure,
  goals: DailyGoal[],
): GoalText | undefined => {
  const goal = goals.find((one) => one.measure === measure)
  if (!goal || goal.type === 'not_tracked') return undefined
  const eaten = totalOf(ingredients, measure)
  const format = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 }).format
  const over = goal.type === 'at_most' && eaten > goal.amount
  const left = Math.abs(goal.amount - Math.round(eaten))
  return {
    text: format(left),
    note:
      measure !== 'calories'
        ? `${goal.type === 'at_most' ? 'at most' : 'at least'} ${format(goal.amount)}`
        : eaten > goal.amount
          ? 'kcal over the goal'
          : 'kcal left',
    share: eaten / goal.amount,
    over,
  }
}

export const totalsOf = (ingredients: Ingredient[]): Totals => {
  const total = (measure: Measure): number => hundredths(totalOf(ingredients, measure)) / 100
  return {
    calories: total('calories'),
    protein: total('protein'),
    carbohydrate: total('carbohydrate'),
    fat: total('fat'),
    fiber: total('fiber'),
    sugar: total('sugar'),
    sodium: total('sodium'),
  }
}
