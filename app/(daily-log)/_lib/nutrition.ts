import type { Ingredient, MealIngredient } from './api/models'
import type { BoxFood, Measure, MeasureText, NutrientText } from './nutrition.model'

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
