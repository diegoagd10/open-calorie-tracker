import { redirect } from 'next/navigation'
import { Today } from '../../../_shared/_components/today'
import { currentDay } from '../../../_shared/_lib/current-day'
import { ownerId } from '../../../_shared/_lib/owner-id'
import { FoodPage } from '../../_components/food-page'
import { MealDetails } from '../../_components/meal-details'
import { findMeal } from '../../_lib/meals'

export const metadata = { title: 'Meal · Open Calorie Tracker' }

export default async function MealPage({ params }: PageProps<'/meals/[id]'>) {
  const meal = await findMeal(await ownerId(), (await params).id)
  if (!meal) redirect('/')
  const day = await currentDay()
  return (
    <FoodPage back="/">
      {day ? <MealDetails meal={meal} timeZone={day.timeZone} /> : <Today>Loading…</Today>}
    </FoodPage>
  )
}
