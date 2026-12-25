export type GoalChoice = {
  measure: string
  label: string
  unit: string
  tone: 'kcal' | 'drink' | 'protein' | 'carbs' | 'fat' | 'fiber' | 'sugar' | 'sodium'
  step: number
  suggested: number
  picks: number[]
}
