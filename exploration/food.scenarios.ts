import { dayRange } from '../app/(daily-log)/_lib/day-range.ts'
import { editIngredient, markMealSeen, sendFood } from '../app/(daily-log)/_lib/food-requests.ts'
import { joinMeals } from '../app/(daily-log)/_lib/meal-view.ts'
import { findMeals, logMeal } from '../app/(daily-log)/_lib/meals.ts'
import { findRecipes } from '../app/(daily-log)/_lib/recipes.ts'
import type { Ingredient, Meal } from '../app/(daily-log)/_lib/api/models/index.ts'
import { database } from '../app/_shared/_lib/database.ts'
import { markMealSeen as markOpenedMealSeen } from '../app/_shared/_lib/meal-seen-actions.ts'
import { deleteRecipe, saveMealAsRecipe } from '../app/_shared/_lib/recipes-actions.ts'
import { meal, mealIngredient } from '../app/_shared/_lib/schema.ts'
import { letTimePass, setClock } from './clock.ts'
import { BEFORE_MIDNIGHT, DAY, LONGER_THAN_ANSWERS_ARE_KEPT } from './day.ts'
import { succeeds } from './network.ts'
import type { Scenario } from './scenario.model.ts'
import { owner } from './stand-ins.ts'

const CALORIES = [10.25, 12] as const

const food = (name: string): Ingredient => ({
  name,
  servingSize: '1 serving',
  quantity: 1,
  calories: 100,
  protein: 0,
  carbohydrate: 0,
  fat: 0,
})

const pendingFood = (
  change: Partial<Parameters<typeof sendFood>[0]>,
): Parameters<typeof sendFood>[0] => ({
  ...change,
  name: 'Food',
  requestId: crypto.randomUUID(),
  undoUntil: 0,
  sent: true,
  failed: false,
})

const saveMeal = async (...names: string[]): Promise<Meal> => {
  const saved = await logMeal(owner.id, {
    id: crypto.randomUUID(),
    ingredients: names.map(food),
    tap: { at: new Date().toISOString(), ...DAY },
  })
  if (!saved) throw new Error('The meal was not saved')
  letTimePass(1)
  return saved
}

const day = async (): Promise<string> =>
  (await findMeals(owner.id, {}))
    .map(
      ({ name, loggedAt, ingredients }) =>
        `${loggedAt} ${name}: ${ingredients.map((one) => `${one.name} ${one.calories}`).join(', ')}`,
    )
    .join('; ')

export const scenarios: Scenario[] = [
  {
    name: 'Add food and Retry',
    rule: 'when the card says saved, the day of the tap has that meal once',
    run: async (choose, presses) => {
      setClock(BEFORE_MIDNIGHT)
      const at = new Date().toISOString()
      const { end } = dayRange(DAY)
      const pending = pendingFood({
        newMeal: { id: crypto.randomUUID(), ingredients: [food('Egg')], tap: { at, ...DAY } },
      })
      for (let press = 1; press < presses; press++) {
        if (await succeeds(sendFood(pending))) {
          const saved = await day()
          return saved === `${at} null: Egg 100`
            ? undefined
            : `The card says saved, and the days have ${saved || 'nothing'}`
        }
        const [listed] = await findMeals(owner.id, {})
        if (listed && choose('delete the meal in the log', [false, true]))
          await succeeds(sendFood(pendingFood({ deletedMeal: listed.id })))
        if (new Date() < end && choose('midnight passes before the next press', [false, true]))
          letTimePass(LONGER_THAN_ANSWERS_ARE_KEPT)
      }
      return undefined
    },
  },
  {
    name: 'Change an ingredient',
    rule: 'when the page closes, the ingredient has the calories it showed',
    run: async (choose, presses) => {
      setClock(BEFORE_MIDNIGHT)
      const [egg] = (await saveMeal('Egg')).ingredients
      if (!egg) return 'The meal has no ingredient'
      const requestId = crypto.randomUUID()
      for (let press = 1; press <= presses; press++) {
        const calories = choose('type', CALORIES)
        if (await succeeds(editIngredient(requestId, egg.id, { calories }))) {
          const saved = await day()
          return saved.endsWith(`: Egg ${calories}`)
            ? undefined
            : `The page showed ${calories}, and the day has ${saved}`
        }
      }
      return undefined
    },
  },
  {
    name: 'Join, Undo and Retry',
    rule: 'after Join there is one meal, and after Undo every meal is as it was',
    run: async (_, presses) => {
      setClock(BEFORE_MIDNIGHT)
      const meals = [await saveMeal('Egg'), await saveMeal('Ham')]
      const before = await day()
      const join = joinMeals(meals, 'Breakfast')
      const joined = pendingFood({ arrangement: join })
      let press = 1
      while (press <= presses && !(await succeeds(sendFood(joined)))) press++
      if (press > presses) return undefined
      const together = await day()
      if (!together.endsWith(' Breakfast: Egg 100, Ham 100') || together.includes(';'))
        return `Join says saved, and the day has ${together}`
      const undone = pendingFood({ arrangement: { before: join.after, after: join.before } })
      for (press = 1; press <= presses; press++)
        if (await succeeds(sendFood(undone))) {
          const after = await day()
          return after === before ? undefined : `Undo says saved, and the day has ${after}`
        }
      return undefined
    },
  },
  {
    name: 'Delete a meal or one ingredient and Retry',
    rule: 'when the card goes away, its food is not in the database',
    run: async (choose, presses) => {
      setClock(BEFORE_MIDNIGHT)
      const { id, ingredients } = await saveMeal('Egg', 'Ham')
      const whole = choose('delete the whole meal', [true, false])
      const pending = pendingFood(
        whole ? { deletedMeal: id } : { deletedIngredient: ingredients[0]?.id },
      )
      for (let press = 1; press <= presses; press++) {
        if (!(await succeeds(sendFood(pending)))) continue
        const db = await database()
        const left = (await db.select().from(mealIngredient)).map(({ name }) => name).join(', ')
        return left === (whole ? '' : 'Ham') ? undefined : `The database keeps ${left}`
      }
      return undefined
    },
  },
  {
    name: 'Open a new meal',
    rule: 'when the mark goes away, the meal is no longer new and has the same food',
    run: async (_, presses) => {
      setClock(BEFORE_MIDNIGHT)
      const { id } = await saveMeal('Egg')
      const db = await database()
      await db.update(meal).set({ isNew: true })
      const before = await day()
      for (let press = 1; press <= presses; press++) {
        if (!(await succeeds(markMealSeen(id)))) continue
        const [seen] = await findMeals(owner.id, {})
        if (seen?.isNew) return 'The mark went away and the meal is still new'
        return (await day()) === before ? undefined : 'Opening the meal changed it'
      }
      return undefined
    },
  },
  {
    name: 'Save as a recipe and Delete',
    rule: 'when the page says it is saved there is one recipe, and after Delete there is none',
    run: async (_, presses) => {
      setClock(BEFORE_MIDNIGHT)
      const { id } = await saveMeal('Egg', 'Ham')
      let press = 1
      while (press <= presses && !(await succeeds(saveMealAsRecipe(id, 'Breakfast')))) press++
      if (press > presses) return undefined
      const [recipe, ...others] = await findRecipes(owner.id)
      if (!recipe || others.length) return `The recipe was saved ${others.length + 1} times`
      if (recipe.ingredients.map(({ name }) => name).join(', ') !== 'Egg, Ham')
        return 'The recipe lost an ingredient'
      for (let again = 1; again < presses; again++)
        if (await succeeds(deleteRecipe(recipe.id)))
          return (await findRecipes(owner.id)).length
            ? 'The page says it is deleted, and the list keeps it'
            : undefined
      return undefined
    },
  },
  {
    name: 'Mark a meal seen from the page',
    rule: 'when the page marks a new meal seen, the meal is no longer new and has the same food',
    run: async (_, presses) => {
      setClock(BEFORE_MIDNIGHT)
      const { id } = await saveMeal('Egg')
      const db = await database()
      await db.update(meal).set({ isNew: true })
      const before = await day()
      for (let press = 1; press <= presses; press++) {
        if (!(await succeeds(markOpenedMealSeen(id)))) continue
        const [seen] = await findMeals(owner.id, {})
        if (seen?.isNew) return 'The page marked the meal seen and it is still new'
        return (await day()) === before ? undefined : 'Marking the meal seen changed it'
      }
      return undefined
    },
  },
]
