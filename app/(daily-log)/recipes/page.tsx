import { Heading } from '../../_shared/_components/heading'
import { Note } from '../../_shared/_components/note'
import { Today } from '../../_shared/_components/today'
import { currentDay } from '../../_shared/_lib/current-day'
import { ownerId } from '../../_shared/_lib/owner-id'
import { FoodPage } from '../_components/food-page'
import { Recipes } from '../_components/recipes'
import { findRecipes } from '../_lib/recipes'

export const metadata = { title: 'Recipes · Open Calorie Tracker' }

export default async function RecipesPage() {
  const recipes = await findRecipes(await ownerId())
  const day = await currentDay()
  return (
    <FoodPage back="/settings">
      <Heading>Recipes</Heading>
      <Note>Meals you save to log again with one tap.</Note>
      {day ? <Recipes recipes={recipes} day={day} /> : <Today>Loading…</Today>}
    </FoodPage>
  )
}
