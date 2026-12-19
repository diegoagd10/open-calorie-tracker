import { PageShell } from '../../_shared/ui/PageShell'
import { MealList } from '../_components/MealList'
import { listMeals, totalCalories } from '../_lib/meals'

export const metadata = { title: 'Meals' }

export default function MealsPage() {
  const meals = listMeals()
  return (
    <PageShell title="Meals">
      <MealList meals={meals} total={totalCalories(meals)} />
    </PageShell>
  )
}
