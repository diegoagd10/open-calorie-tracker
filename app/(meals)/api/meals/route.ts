import { listMeals, totalCalories } from '../../_lib/meals'

export function GET() {
  const meals = listMeals()
  return Response.json({ meals, totalCalories: totalCalories(meals) })
}
