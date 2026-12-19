export type Meal = { id: string; name: string; calories: number }

const meals: readonly Meal[] = [
  { id: 'breakfast', name: 'Oatmeal with berries', calories: 320 },
  { id: 'lunch', name: 'Chicken salad', calories: 450 },
  { id: 'snack', name: 'Greek yogurt', calories: 150 },
  { id: 'dinner', name: 'Salmon with rice', calories: 610 },
]

export function listMeals(): readonly Meal[] {
  return meals
}

export function totalCalories(list: readonly Meal[]): number {
  return list.reduce((sum, meal) => sum + meal.calories, 0)
}
