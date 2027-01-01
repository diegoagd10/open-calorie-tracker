import { redirect } from 'next/navigation'
import { Today } from '../../../_shared/_components/today'
import { currentDay } from '../../../_shared/_lib/current-day'
import { dateIn } from '../../../_shared/_lib/follow-today'
import { ownerId } from '../../../_shared/_lib/owner-id'
import { FoodPage } from '../../_components/food-page'
import { MealDetails } from '../../_components/meal-details'
import { RefreshAfterSeen } from '../../_components/refresh-after-seen'
import { markMealSeen } from '../../../_shared/_lib/meal-seen-actions'
import { findMeal } from '../../_lib/meals'
import { pathOnDay } from '../../_lib/shown-day'

export const metadata = { title: 'Meal · Open Calorie Tracker' }

export default async function MealPage({ params }: PageProps<'/meals/[id]'>) {
  const found = await findMeal(await ownerId(), (await params).id)
  if (!found) redirect('/')
  if (found.isNew) await markMealSeen(found.id)
  const meal = found.isNew ? { ...found, isNew: false } : found
  const day = await currentDay()
  const back = day ? pathOnDay('/', dateIn(new Date(meal.loggedAt), day.timeZone), day.date) : '/'
  return (
    <FoodPage back={back}>
      {day ? (
        <>
          {found.isNew && <RefreshAfterSeen />}
          <MealDetails meal={meal} timeZone={day.timeZone} back={back} />
        </>
      ) : (
        <Today>Loading…</Today>
      )}
    </FoodPage>
  )
}
