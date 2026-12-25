import { Heading } from '../../_shared/_components/heading'
import { Today } from '../../_shared/_components/today'
import { currentDay } from '../../_shared/_lib/current-day'
import { FoodPage } from '../_components/food-page'
import { NewFoodForm } from '../_components/new-food-form'
import { pathOnDay, shownDay } from '../_lib/shown-day'

export const metadata = { title: 'New food · Open Calorie Tracker' }

export default async function NewFoodPage({ searchParams }: PageProps<'/new-food'>) {
  const { name, day: asked } = await searchParams
  const today = await currentDay()
  const day = today && shownDay(String(asked), today)
  const back = day ? pathOnDay('/', day.date, today.date) : '/'
  return (
    <FoodPage back={back}>
      <Heading>New food</Heading>
      {day ? (
        <NewFoodForm name={typeof name === 'string' ? name : ''} day={day} back={back} />
      ) : (
        <Today>Loading…</Today>
      )}
    </FoodPage>
  )
}
