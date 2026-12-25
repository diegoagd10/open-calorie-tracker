type Food = {
  name: string
  servingSize: string
  quantity: number
  calories: number
  protein: number
  carbohydrate: number
  fat: number
}

export type ToolInput = {
  id?: number | string
  amount?: number
  requestId?: string
  timeZone?: string
  date?: string
  time?: string
  newMeals?: { ingredients: Food[] }[]
  deletedMeals?: string[]
  mealId?: string
  name?: string
  startDate?: string
  measure?: string
  type?: string
  goalWeight?: number
  weight?: number
}
