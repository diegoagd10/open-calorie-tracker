import type { Meal, MealGroup } from './api/models'
import type { Arrangement, ShownMeal } from './food-changes.model'
import type { PendingFood } from './pending-food.model'

export const titleOf = ({ name, ingredients }: Pick<Meal, 'name' | 'ingredients'>): string =>
  name !== null && ingredients.length > 1 ? name : ingredients.map((one) => one.name).join(', ')

export const groupName = (meals: Meal[]): string =>
  meals.find(({ name, ingredients }) => name !== null && ingredients.length > 1)?.name ?? ''

const groupOf = ({ id, name, loggedAt, ingredients }: Meal): MealGroup => ({
  id,
  name,
  loggedAt,
  ingredientIds: ingredients.map((one) => one.id),
})

export const withChanges = (saved: Meal[], changes: PendingFood[]): ShownMeal[] => {
  let meals = saved
  for (const { failed, arrangement, deletedMeal, deletedIngredient } of changes) {
    if (failed) continue
    const groups = arrangement?.after ?? []
    const moved = new Map(
      groups.flatMap(({ id, ingredientIds }) => ingredientIds.map((one) => [one, id])),
    )
    const all = meals.flatMap(({ id, ingredients }) =>
      ingredients.map((ingredient) => ({ ingredient, home: moved.get(ingredient.id) ?? id })),
    )
    const shown = meals
    meals = [...meals.filter(({ id }) => !groups.some((group) => group.id === id)), ...groups].map(
      ({ id, name, loggedAt }) => ({
        id,
        name,
        loggedAt,
        isNew: shown.some((meal) => meal.id === id && meal.isNew),
        ingredients: all.flatMap(({ ingredient, home }) => (home === id ? [ingredient] : [])),
      }),
    )
    meals = meals
      .filter(({ id }) => id !== deletedMeal)
      .map((meal) => ({
        ...meal,
        ingredients: meal.ingredients.filter(({ id }) => id !== deletedIngredient),
      }))
  }
  const waiting = changes.flatMap((pending) => {
    const { newMeal } = pending
    if (!newMeal || saved.some(({ id }) => id === newMeal.id)) return []
    const { id, name = null, ingredients, tap } = newMeal
    return [
      {
        id,
        name,
        loggedAt: tap.at,
        isNew: false,
        ingredients: ingredients.map((one, index) => ({ id: -index, ...one })),
        pending,
      },
    ]
  })
  return [...meals.map((meal) => ({ ...meal, pending: undefined })), ...waiting]
    .filter(({ ingredients }) => ingredients.length)
    .toSorted((one, other) => one.loggedAt.localeCompare(other.loggedAt))
}

export const joinMeals = (meals: Meal[], name: string): Arrangement => {
  const [first, ...others] = meals.map(groupOf)
  if (!first) throw new Error('Join at least one meal')
  return {
    done: `Joined in ${name}`,
    before: [first, ...others],
    after: [
      {
        ...first,
        name,
        ingredientIds: [first, ...others].flatMap(({ ingredientIds }) => ingredientIds),
      },
    ],
  }
}

export const splitMeal = (meal: Meal): Arrangement => ({
  done: `Split ${titleOf(meal)}`,
  before: [groupOf(meal)],
  after: meal.ingredients.map(({ id }, index) => ({
    id: index ? crypto.randomUUID() : meal.id,
    name: null,
    loggedAt: meal.loggedAt,
    ingredientIds: [id],
  })),
})

export const takeOut = (meal: Meal, ingredientId: number): Arrangement => {
  const group = groupOf(meal)
  const taken = meal.ingredients.find(({ id }) => id === ingredientId)
  return {
    done: `${taken?.name} is on its own now`,
    before: [group],
    after: [
      { ...group, ingredientIds: group.ingredientIds.filter((id) => id !== ingredientId) },
      {
        id: crypto.randomUUID(),
        name: null,
        loggedAt: meal.loggedAt,
        ingredientIds: [ingredientId],
      },
    ],
  }
}
