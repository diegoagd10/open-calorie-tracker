import type { Meal } from './api/models'
import { editIngredient } from './edit-ingredient'
import type { MealChange } from './meal-changes.model'

export const mealsAfter = (before: Meal[], change: MealChange): Meal[] => {
  const homes = new Map(
    change.groupedMeals.flatMap(({ id, ingredientIds }) => ingredientIds.map((one) => [one, id])),
  )
  const kept = before
    .flatMap(({ id, ingredients }) =>
      ingredients.map((one) => ({
        home: homes.get(one.id) ?? id,
        ingredient: editIngredient(
          one,
          change.changedIngredients.find(({ ingredientId }) => ingredientId === one.id)?.edit ?? {},
        ),
      })),
    )
    .filter(({ ingredient }) => !change.deletedIngredients.includes(ingredient.id))
    .toSorted((one, other) => one.ingredient.id - other.ingredient.id)
  const added = [
    ...change.newIngredients.map(({ mealId, ingredient }) => ({ home: mealId, ingredient })),
    ...change.newMeals.flatMap(({ id, ingredients }) =>
      ingredients.map((ingredient) => ({ home: id, ingredient })),
    ),
  ].map(({ home, ingredient }) => ({ home, ingredient: { id: 0, ...ingredient } }))
  const all = [...kept, ...added]
  return [
    ...before.filter(({ id }) => !change.groupedMeals.some((group) => group.id === id)),
    ...change.groupedMeals.map((group) => ({ ...group, isNew: false })),
    ...change.newMeals.map((one) => ({ ...one, isNew: true })),
  ]
    .filter(({ id }) => !change.deletedMeals.includes(id))
    .map(({ id, name, loggedAt, isNew }) => {
      const edit = change.changedMeals.find(({ mealId }) => mealId === id)
      return {
        id,
        name: edit?.name ?? name,
        loggedAt: edit?.loggedAt ?? loggedAt,
        isNew,
        ingredients: all.filter(({ home }) => home === id).map(({ ingredient }) => ingredient),
      }
    })
    .filter(({ ingredients }) => ingredients.length)
    .toSorted((one, other) => one.loggedAt.localeCompare(other.loggedAt))
}
