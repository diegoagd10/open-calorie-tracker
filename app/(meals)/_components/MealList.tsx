import type { Meal } from '../_lib/meals'

export function MealList({ meals, total }: { meals: readonly Meal[]; total: number }) {
  return (
    <table>
      <thead>
        <tr>
          <th>Meal</th>
          <th>Calories</th>
        </tr>
      </thead>
      <tbody>
        {meals.map((meal) => (
          <tr key={meal.id}>
            <td>{meal.name}</td>
            <td>{meal.calories}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th>Total</th>
          <td>{total}</td>
        </tr>
      </tfoot>
    </table>
  )
}
