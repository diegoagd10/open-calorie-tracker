export type Measure = 'calories' | 'protein' | 'carbohydrate' | 'fat' | 'fiber' | 'sugar' | 'sodium'

export type MeasureText = {
  measure: Measure
  label: string
  unit: string
  tone: 'kcal' | 'protein' | 'carbs' | 'fat' | 'fiber' | 'sugar' | 'sodium'
}

export type NutrientText = MeasureText & { value: string }

export type BoxFood = { key: number; name: string; calories: number }

export type GoalText = { text: string; note: string; share: number; over: boolean }

export type Totals = Record<Measure, number>
