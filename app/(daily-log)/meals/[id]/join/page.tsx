import { redirect } from 'next/navigation'
import { Heading } from '../../../../_shared/_components/heading'
import { Today } from '../../../../_shared/_components/today'
import { currentDay } from '../../../../_shared/_lib/current-day'
import { dateIn } from '../../../../_shared/_lib/follow-today'
import { ownerId } from '../../../../_shared/_lib/owner-id'
import { FoodPage } from '../../../_components/food-page'
import { JoinForm } from '../../../_components/join-form'
import { dayRange } from '../../../_lib/day-range'
import { findMeal, findMeals } from '../../../_lib/meals'
import { pathOnDay } from '../../../_lib/shown-day'

export const metadata = { title: 'Join foods · Open Calorie Tracker' }

export default async function JoinPage({ params }: PageProps<'/meals/[id]/join'>) {
  const userId = await ownerId()
  const { id } = await params
  const meal = await findMeal(userId, id)
  if (!meal) redirect('/')
  const today = await currentDay()
  const day = today && {
    date: dateIn(new Date(meal.loggedAt), today.timeZone),
    timeZone: today.timeZone,
  }
  return (
    <FoodPage back={`/meals/${id}`}>
      <Heading>Join foods</Heading>
      {day ? (
        <JoinForm
          meals={await findMeals(userId, dayRange(day))}
          picked={id}
          back={pathOnDay('/', day.date, today.date)}
        />
      ) : (
        <Today>Loading…</Today>
      )}
    </FoodPage>
  )
}
