import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { answerOnce } from '../../../_shared/_lib/answer-once'
import { answerTool } from '../../../_shared/_lib/answer-tool'
import { goalsOn } from '../../../_shared/_lib/goals'
import type { OutsideAccess } from '../../../_shared/_lib/outside-access.model'
import { removeRecipe, saveRecipe } from '../../../_shared/_lib/saved-recipes'
import {
  ADDS,
  CHANGES,
  DELETED,
  Deleted,
  READS,
  date,
  time,
  timeZone,
} from '../../../_shared/_lib/tool-inputs'
import { ToolRefusal } from '../../../_shared/_lib/tool-refusal'
import { Ingredient, IngredientEdit, Meal, MealGroup } from '../api/models'
import { dayRange } from '../day-range'
import { planMealChange, saveMealChange, stateOf } from '../meal-changes'
import type { MealChange } from '../meal-changes.model'
import { findFoodsEatenBefore, findMeals } from '../meals'
import { localMoment } from '../moment'
import { totalsOf } from '../nutrition'
import { checkPreview, signPreview } from '../preview'
import type { Preview } from '../preview.model'
import { findRecipes } from '../recipes'
import type { LocalMeal, SavedMeals, ShownMeal } from '../local-meal.model'

const NOT_FOUND = 'This meal does not exist'
const MOST_FOUND = 10

const name = z.string().trim().min(1).max(120)
const mealId = z.uuid().describe('The id of a meal from get_meals')
const ingredientId = z.int().positive().describe('The id of an ingredient from get_meals')
const newIngredients = z
  .object({ mealId, ingredient: Ingredient })
  .array()
  .max(50)
  .default([])
  .describe('Foods to add to a meal that is already logged')
const deletedMeals = mealId.array().max(50).default([])
const deletedIngredients = ingredientId.array().max(50).default([])

const day = { date: z.string().describe('The day it counts in'), time: z.string() }
const measured = z.number()
const Totals = z.object({
  calories: measured,
  protein: measured,
  carbohydrate: measured,
  fat: measured,
  fiber: measured,
  sugar: measured,
  sodium: measured,
})
const Listed = Meal.omit({ loggedAt: true }).extend(day)
const Shown = z.object({
  name: z.string().nullable(),
  ...day,
  ingredients: Ingredient.array(),
  totals: Totals,
})
const Recipe = z.object({
  id: z.string(),
  name: z.string(),
  ingredients: Ingredient.array(),
  totals: Totals,
})
const Signed = z
  .object({
    id: z.uuid(),
    expiresAt: z.iso.datetime(),
    mealIds: z.uuid().array(),
    before: z.string(),
    after: z.string(),
    signature: z.string(),
  })
  .describe('Send it back exactly as it came')
const Change = z
  .object({
    newMeals: z
      .object({
        id: z.uuid(),
        name: name.nullable(),
        loggedAt: z.iso.datetime(),
        ingredients: Ingredient.array().min(1).max(50),
      })
      .array(),
    newIngredients,
    changedMeals: z
      .object({
        mealId: z.uuid(),
        name: name.optional(),
        loggedAt: z.iso.datetime().optional(),
      })
      .array(),
    changedIngredients: z.object({ ingredientId, edit: IngredientEdit }).array(),
    groupedMeals: MealGroup.array(),
    deletedMeals,
    deletedIngredients,
  })
  .describe('The change it worked out. Send it back exactly as it came')
const SavedChange = z.object({ preview: Signed, change: Change, timeZone })

const toLocal = ({ loggedAt, ...meal }: Meal, zone: string): LocalMeal => ({
  ...meal,
  ...localMoment(loggedAt, zone),
})

const shown = (meal: LocalMeal): ShownMeal => ({
  name: meal.name,
  date: meal.date,
  time: meal.time,
  ingredients: meal.ingredients.map(({ id: _id, ...ingredient }) => ingredient),
  totals: totalsOf(meal.ingredients),
})

const deletes = (change: MealChange): boolean =>
  change.deletedMeals.length + change.deletedIngredients.length > 0

const savePreview = async (
  { userId, clientId }: OutsideAccess,
  preview: Preview,
  change: MealChange,
  zone: string,
): Promise<SavedMeals> => {
  await checkPreview({ userId, clientId }, preview, change)
  const save = async (): Promise<SavedMeals> => {
    const now = await findMeals(userId, { ids: preview.mealIds })
    if (stateOf(now) !== preview.after) {
      if (stateOf(now) !== preview.before)
        throw new ToolRefusal('This changed after the preview. Show a new one and ask again.')
      await saveMealChange(userId, change)
    }
    const meals = await findMeals(userId, { ids: preview.mealIds })
    return { meals: meals.map((meal) => toLocal(meal, zone)) }
  }
  const saved: SavedMeals[] = []
  await answerOnce(`${userId} ${preview.id}`, async () => {
    saved.push(await save())
    return new Response()
  })
  return saved[0] ?? save()
}

export const registerFoodTools = (server: McpServer, access: OutsideAccess): void => {
  const { userId, clientId, scopes } = access
  if (scopes.includes('food:read')) {
    server.registerTool(
      'get_meals',
      {
        title: 'See meals',
        description:
          'Lists the meals of one day with their ingredients, and the totals of the day.',
        inputSchema: z.object({ date, timeZone }),
        outputSchema: z.object({ meals: Listed.array(), totals: Totals }),
        annotations: { ...READS, readOnlyHint: true },
      },
      (asked) =>
        answerTool(async () => {
          const meals = await findMeals(userId, dayRange(asked))
          return {
            meals: meals.map((meal) => toLocal(meal, asked.timeZone)),
            totals: totalsOf(meals.flatMap(({ ingredients }) => ingredients)),
          }
        }),
    )
    server.registerTool(
      'find_foods',
      {
        title: 'Find foods',
        description:
          'Finds saved recipes and foods eaten before by name, with their nutrition. Look here before estimating.',
        inputSchema: z.object({ search: z.string().trim().min(1).max(60) }),
        outputSchema: z.object({ recipes: Recipe.array(), ingredients: Ingredient.array() }),
        annotations: { ...READS, readOnlyHint: true },
      },
      ({ search }) =>
        answerTool(async () => {
          const text = search.toLowerCase()
          const recipes = (await findRecipes(userId))
            .filter((recipe) => recipe.name.toLowerCase().includes(text))
            .slice(0, MOST_FOUND)
            .map((recipe) => ({ ...recipe, totals: totalsOf(recipe.ingredients) }))
          const ingredients = (await findFoodsEatenBefore(userId))
            .filter((food) => food.name.toLowerCase().includes(text))
            .slice(0, MOST_FOUND)
          return { recipes, ingredients }
        }),
    )
  }
  if (!scopes.includes('food:write')) return
  server.registerTool(
    'preview_food_change',
    {
      title: 'Preview a food change',
      description:
        'Works out what logging, correcting, joining, splitting or deleting food would do. It saves nothing. Put everything the user asked for in one call, and send only what changes. Show the user the meals before and after, the day of each new meal and the calories of each day, and ask if it is right.',
      inputSchema: z.object({
        timeZone,
        newMeals: z
          .object({
            name: name.optional().describe('Leave it out for a single food'),
            date: date
              .optional()
              .describe('The day they ate it, as YYYY-MM-DD. Leave it out for today.'),
            time: time.optional(),
            ingredients: Ingredient.array().min(1).max(50),
          })
          .array()
          .max(20)
          .default([])
          .describe('Meals to log, from today or from any past day the user forgot'),
        newIngredients,
        changedMeals: z
          .object({
            mealId,
            name: name.optional(),
            date: date.optional().describe('The day it moves to, as YYYY-MM-DD'),
            time: time.optional(),
          })
          .array()
          .max(20)
          .default([])
          .describe('A new name, time or day for a meal. Send only what changes.'),
        changedIngredients: z
          .object({ ingredientId, edit: IngredientEdit })
          .array()
          .max(50)
          .default([])
          .describe('New amounts or nutrition for an ingredient. Send only what changes.'),
        groupedMeals: z
          .object({
            mealId: mealId
              .optional()
              .describe('The meal that receives them. Leave it out for a new one.'),
            name: name.optional().describe('Leave it out to keep the name it has'),
            ingredientIds: ingredientId.array().min(1).max(50),
          })
          .array()
          .max(50)
          .default([])
          .describe(
            'Which ingredients end up together, to join or split meals. Ingredients not listed stay where they are.',
          ),
        deletedMeals,
        deletedIngredients,
      }),
      outputSchema: z.object({
        preview: Signed,
        change: Change,
        saveWith: z.enum(['save_food_change', 'save_food_deletion']),
        before: Shown.array().describe('The meals this touches, as they are now'),
        after: Shown.array().describe('The same meals, as they would be'),
        days: z
          .object({
            date: z.string(),
            before: z.number(),
            after: z.number(),
            goal: z.object({ type: z.string(), amount: z.number() }).nullable(),
          })
          .array()
          .describe('The calories of each day it touches, and the goal of that day'),
      }),
      annotations: { ...READS, readOnlyHint: true },
    },
    ({ timeZone: zone, ...request }) =>
      answerTool(async () => {
        const planned = await planMealChange(userId, request, zone)
        const before = planned.before.map((meal) => toLocal(meal, zone))
        const after = planned.after.map((meal) => toLocal(meal, zone))
        const dates = [...new Set([...before, ...after].map((meal) => meal.date))].sort()
        const days = await Promise.all(
          dates.map(async (touched) => {
            const meals = await findMeals(userId, dayRange({ date: touched, timeZone: zone }))
            const others = meals.filter(({ id }) => !before.some((meal) => meal.id === id))
            const goal = scopes.includes('goals:read')
              ? (await goalsOn(userId, touched)).find(({ measure }) => measure === 'calories')
              : undefined
            return {
              date: touched,
              before: totalsOf(meals.flatMap(({ ingredients }) => ingredients)).calories,
              after: totalsOf(
                [...others, ...after.filter((meal) => meal.date === touched)].flatMap(
                  ({ ingredients }) => ingredients,
                ),
              ).calories,
              goal:
                goal && goal.type !== 'not_tracked'
                  ? { type: goal.type, amount: goal.amount }
                  : null,
            }
          }),
        )
        return {
          preview: await signPreview({ userId, clientId }, planned),
          change: planned.change,
          saveWith: deletes(planned.change) ? 'save_food_deletion' : 'save_food_change',
          before: before.map(shown),
          after: after.map(shown),
          days,
        }
      }),
  )
  server.registerTool(
    'save_food_change',
    {
      title: 'Save a food change',
      description:
        'Saves a preview that deletes nothing. Call it only after the user said yes to that preview. Send preview and change exactly as preview_food_change answered them.',
      inputSchema: SavedChange,
      outputSchema: z.object({ meals: Listed.array() }),
      annotations: ADDS,
    },
    ({ preview, change, timeZone: zone }) =>
      answerTool(async () => {
        if (deletes(change))
          throw new ToolRefusal('This change deletes food. Use save_food_deletion.')
        return savePreview(access, preview, change, zone)
      }),
  )
  server.registerTool(
    'save_food_deletion',
    {
      title: 'Save a change that deletes food',
      description:
        'Saves a preview that deletes meals or ingredients for good, with everything else in it. Call it only after the user said yes to that preview. Send preview and change exactly as preview_food_change answered them.',
      inputSchema: SavedChange,
      outputSchema: z.object({ meals: Listed.array() }),
      annotations: CHANGES,
    },
    ({ preview, change, timeZone: zone }) =>
      answerTool(async () => {
        if (!deletes(change))
          throw new ToolRefusal('This change deletes nothing. Use save_food_change.')
        return savePreview(access, preview, change, zone)
      }),
  )
  server.registerTool(
    'save_recipe',
    {
      title: 'Save a recipe',
      description:
        'Saves a copy of a meal to log it again another day. A recipe with the same name is replaced.',
      inputSchema: z.object({ mealId, name }),
      outputSchema: Recipe,
      annotations: CHANGES,
    },
    (input) =>
      answerTool(async () => {
        const id = await saveRecipe(userId, input.mealId, input.name)
        const saved = (await findRecipes(userId)).find((recipe) => recipe.id === id)
        return saved && { ...saved, totals: totalsOf(saved.ingredients) }
      }, NOT_FOUND),
  )
  server.registerTool(
    'delete_recipe',
    {
      title: 'Delete a recipe',
      description: 'Deletes a saved recipe. The meals logged with it stay.',
      inputSchema: z.object({ id: z.uuid().describe('The id of a recipe from find_foods') }),
      outputSchema: Deleted,
      annotations: CHANGES,
    },
    ({ id }) =>
      answerTool(
        async () => ((await removeRecipe(userId, id)) ? DELETED : undefined),
        'This recipe does not exist',
      ),
  )
}
