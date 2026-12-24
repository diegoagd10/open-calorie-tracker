import { Heading } from '../../_shared/_components/heading'
import { Today } from '../../_shared/_components/today'
import { currentDay } from '../../_shared/_lib/current-day'
import { FoodPage } from '../_components/food-page'
import { NewFoodForm } from '../_components/new-food-form'

export const metadata = { title: 'New food · Open Calorie Tracker' }

export default async function NewFoodPage({ searchParams }: PageProps<'/new-food'>) {
  const { name } = await searchParams
  const day = await currentDay()
  return (
    <FoodPage back="/">
      <Heading>New food</Heading>
      {day ? (
        <NewFoodForm name={typeof name === 'string' ? name : ''} day={day} />
      ) : (
        <Today>Loading…</Today>
      )}
    </FoodPage>
  )
}
