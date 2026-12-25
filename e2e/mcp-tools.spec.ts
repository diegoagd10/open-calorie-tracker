import type { APIRequestContext, Locator, Page } from '@playwright/test'
import { expect, test } from './auth'
import { FoodPreview } from './food-preview.model'
import { KnownFoods } from './known-foods.model'
import { LoggedWater } from './logged-water.model'
import { CLAUDE, CLAUDE_CODE, TIME_ZONE, callTool, connect, logWater, register } from './mcp-client'
import { MealDay } from './meal-day.model'
import type { FoodRequest, ToolResult } from './outside-app.model'
import { SEPARATE_APP_URL, startSeparateApp } from './separate-app'
import type { SeparateApp } from './separate-app.model'
import { BOTTLE, addContainer, pageTitle } from './water'

const FACTS = { servingSize: '1 serving', quantity: 1, protein: 10, carbohydrate: 10, fat: 5 }
const EGG = { ...FACTS, name: 'Egg', calories: 78 }
const TOAST = { ...FACTS, name: 'Toast', calories: 90.5 }
const RICE = { ...FACTS, name: 'Rice', calories: 200 }
const CHANGED = 'This changed after the preview. Show a new one and ask again.'

test.use({ timezoneId: TIME_ZONE, storedPasskey: false })

const day = (ago: number): string =>
  Temporal.Now.plainDateISO(TIME_ZONE).subtract({ days: ago }).toString()

const previewOf = async (
  request: APIRequestContext,
  token: string,
  change: FoodRequest,
): Promise<FoodPreview> => {
  const { failed, text } = await callTool(request, token, 'preview_food_change', {
    timeZone: TIME_ZONE,
    ...change,
  })
  expect(failed, text).toBe(false)
  return FoodPreview.parse(JSON.parse(text))
}

const save = (
  request: APIRequestContext,
  token: string,
  { preview, change, saveWith }: FoodPreview,
): Promise<ToolResult> =>
  callTool(request, token, saveWith, { preview, change, timeZone: TIME_ZONE })

const saveFood = async (
  request: APIRequestContext,
  token: string,
  change: FoodRequest,
): Promise<MealDay['meals']> => {
  const { failed, text } = await save(request, token, await previewOf(request, token, change))
  expect(failed, text).toBe(false)
  return MealDay.parse(JSON.parse(text)).meals
}

const mealsOf = async (
  request: APIRequestContext,
  token: string,
  ago: number = 0,
): Promise<MealDay['meals']> => {
  const { text } = await callTool(request, token, 'get_meals', {
    date: day(ago),
    timeZone: TIME_ZONE,
  })
  return MealDay.parse(JSON.parse(text)).meals
}

const cards = (page: Page): Locator =>
  page.getByRole('list', { name: 'Meals' }).getByRole('listitem')

test.describe('what Claude can do', () => {
  let app: SeparateApp
  let token: string
  test.beforeEach(async ({ page, request }, testInfo) => {
    app = await startSeparateApp(testInfo.outputPath('app.sqlite'), SEPARATE_APP_URL)
    await register(page)
    token = (await connect(page, request, CLAUDE)).access_token
  })
  test.afterEach(async () => {
    await app[Symbol.asyncDispose]()
  })

  test('shows food before saving it, and the day marks it as new until it is opened', async ({
    page,
    request,
  }) => {
    const shown = await previewOf(request, token, {
      newMeals: [{ name: 'Breakfast', ingredients: [EGG, TOAST] }],
    })
    expect(shown.after).toMatchObject([{ name: 'Breakfast', totals: { calories: 168.5 } }])
    expect(shown.days).toEqual([{ date: day(0), before: 0, after: 168.5, goal: null }])
    expect(await mealsOf(request, token)).toEqual([])

    const first = await save(request, token, shown)
    expect(await save(request, token, shown)).toEqual(first)

    await page.goto(SEPARATE_APP_URL)
    await expect(cards(page)).toHaveCount(1)
    await expect(cards(page)).toContainText('New')
    await cards(page)
      .getByRole('link', { name: /^Breakfast, 169 kcal, .*, new$/ })
      .click()
    await expect(pageTitle(page, 'Breakfast')).toBeVisible()
    await expect.poll(async () => (await mealsOf(request, token))[0]?.isNew).toBe(false)
    await page.getByRole('link', { name: 'Back' }).click()
    await expect(cards(page)).toHaveCount(1)
    await expect(cards(page).getByText('New', { exact: true })).toHaveCount(0)
  })

  test('logs food that the user forgot, in its own day', async ({ request }) => {
    await callTool(request, token, 'set_daily_goal', {
      startDate: day(7),
      measure: 'calories',
      type: 'at_most',
      amount: 2000,
    })
    const shown = await previewOf(request, token, {
      newMeals: [
        { date: day(7), time: '08:30', ingredients: [EGG] },
        { date: day(1), ingredients: [RICE] },
      ],
    })
    const goal = { type: 'at_most', amount: 2000 }
    expect(shown.days).toEqual([
      { date: day(7), before: 0, after: 78, goal },
      { date: day(1), before: 0, after: 200, goal },
    ])

    await save(request, token, shown)

    expect(await mealsOf(request, token, 7)).toMatchObject([{ time: '08:30', name: null }])
    expect(await mealsOf(request, token, 1)).toMatchObject([{ time: '23:59' }])
    expect(await mealsOf(request, token)).toEqual([])
  })

  test('reads a day with a serving of 100 characters', async ({ request }) => {
    const servingSize = 'a'.repeat(100)
    await saveFood(request, token, { newMeals: [{ ingredients: [{ ...EGG, servingSize }] }] })

    const { failed, text } = await callTool(request, token, 'get_meals', {
      date: day(0),
      timeZone: TIME_ZONE,
    })

    expect(failed, text).toBe(false)
    expect(text).toContain(`"servingSize":"${servingSize}"`)
  })

  test('corrects, joins and moves food in one change', async ({ request }) => {
    const [egg, rice] = await saveFood(request, token, {
      newMeals: [
        { date: day(1), time: '08:00', ingredients: [EGG] },
        { date: day(1), time: '09:00', ingredients: [RICE] },
      ],
    })
    const ids = [egg?.ingredients[0]?.id ?? 0, rice?.ingredients[0]?.id ?? 0]

    const saved = await saveFood(request, token, {
      changedIngredients: [{ ingredientId: ids[1] ?? 0, edit: { calories: 250.25 } }],
      groupedMeals: [{ mealId: egg?.id ?? '', name: 'Fried rice', ingredientIds: ids }],
      newIngredients: [{ mealId: egg?.id ?? '', ingredient: TOAST }],
      changedMeals: [{ mealId: egg?.id ?? '', date: day(2) }],
    })

    expect(saved).toMatchObject([
      {
        id: egg?.id,
        name: 'Fried rice',
        date: day(2),
        time: '08:00',
        ingredients: [{ name: 'Egg' }, { name: 'Rice', calories: 250.25 }, { name: 'Toast' }],
      },
    ])
    expect(await mealsOf(request, token, 2)).toEqual(saved)
    expect(await mealsOf(request, token, 1)).toEqual([])
  })

  test('splits a meal', async ({ request }) => {
    const [meal] = await saveFood(request, token, {
      newMeals: [{ name: 'Breakfast', date: day(1), time: '08:00', ingredients: [EGG, TOAST] }],
    })

    await saveFood(request, token, {
      groupedMeals: [{ ingredientIds: [meal?.ingredients[1]?.id ?? 0] }],
    })

    const after = await mealsOf(request, token, 1)
    expect(
      after.map(({ ingredients }) => ingredients.map(({ name }) => name).join()).sort(),
    ).toEqual(['Egg', 'Toast'])
  })

  test('deletes food only with the tool that says so', async ({ request }) => {
    const [meal] = await saveFood(request, token, { newMeals: [{ ingredients: [EGG] }] })
    const shown = await previewOf(request, token, { deletedMeals: [meal?.id ?? ''] })
    expect(shown).toMatchObject({ saveWith: 'save_food_deletion', after: [] })

    const refused = await save(request, token, { ...shown, saveWith: 'save_food_change' })
    expect(refused).toEqual({
      failed: true,
      text: 'This change deletes food. Use save_food_deletion.',
    })
    expect(await mealsOf(request, token)).toHaveLength(1)

    expect(await save(request, token, shown)).toEqual({ failed: false, text: '{"meals":[]}' })
    expect(await mealsOf(request, token)).toEqual([])
  })

  test('refuses a preview when its food changed after it', async ({ request }) => {
    const [meal] = await saveFood(request, token, { newMeals: [{ ingredients: [EGG] }] })
    const ingredientId = meal?.ingredients[0]?.id ?? 0
    const shown = await previewOf(request, token, {
      changedIngredients: [{ ingredientId, edit: { calories: 100 } }],
    })
    await saveFood(request, token, {
      changedIngredients: [{ ingredientId, edit: { calories: 90 } }],
    })

    expect(await save(request, token, shown)).toEqual({ failed: true, text: CHANGED })
    expect((await mealsOf(request, token))[0]?.ingredients).toMatchObject([{ calories: 90 }])
  })

  test('refuses anything the user did not see', async ({ page, request }) => {
    const shown = await previewOf(request, token, { newMeals: [{ ingredients: [EGG] }] })
    const [meal] = shown.change.newMeals
    if (!meal) throw new Error('Missing meal')
    const changed = { ...meal, ingredients: [{ ...EGG, calories: 10 }] }
    const { access_token: other } = await connect(page, request, CLAUDE_CODE)

    for (const refused of [
      await save(request, token, { ...shown, change: { ...shown.change, newMeals: [changed] } }),
      await save(request, other, shown),
    ])
      expect(refused).toEqual({
        failed: true,
        text: 'This is not what the user saw. Show a new preview and ask again.',
      })
    expect(await mealsOf(request, token)).toEqual([])
  })

  for (const { problem, change, message } of [
    {
      problem: 'a day that has not come',
      change: { newMeals: [{ date: day(-1), ingredients: [EGG] }] },
      message: 'This has not happened yet.',
    },
    {
      problem: 'a meal that does not exist',
      change: { deletedMeals: ['1f0c2a54-7b1e-4d3a-9c55-0a6f3d1e8b21'] },
      message: 'does not exist',
    },
    {
      problem: 'an ingredient in two meals',
      change: { groupedMeals: [{ ingredientIds: [1] }, { ingredientIds: [1] }] },
      message: 'An ingredient can only be in one meal',
    },
    {
      problem: 'two edits of the same ingredient',
      change: {
        changedIngredients: [
          { ingredientId: 1, edit: { calories: 100 } },
          { ingredientId: 1, edit: { calories: 200 } },
        ],
      },
      message: 'Send only one change for each meal and each ingredient',
    },
  ]) {
    test(`refuses to preview ${problem}`, async ({ request }) => {
      const refused = await callTool(request, token, 'preview_food_change', {
        timeZone: TIME_ZONE,
        ...change,
      })

      expect(refused.failed).toBe(true)
      expect(refused.text).toContain(message)
    })
  }

  test('finds, saves and deletes recipes', async ({ page, request }) => {
    const [meal] = await saveFood(request, token, {
      newMeals: [{ name: 'Breakfast', ingredients: [EGG, TOAST] }],
    })
    const saved = await callTool(request, token, 'save_recipe', {
      mealId: meal?.id ?? '',
      name: 'Eggs on toast',
    })
    expect(saved.failed).toBe(false)

    const { text } = await callTool(request, token, 'find_foods', { search: 'TOAST' })
    const found: KnownFoods = KnownFoods.parse(JSON.parse(text))
    expect(found).toMatchObject({
      recipes: [{ name: 'Eggs on toast', totals: { calories: 168.5 } }],
      ingredients: [{ name: 'Toast', calories: 90.5 }],
    })
    await page.goto(`${SEPARATE_APP_URL}/recipes`)
    await expect(page.getByRole('list', { name: 'Recipes' })).toContainText('Eggs on toast')

    const id = found.recipes[0]?.id ?? ''
    expect((await callTool(request, token, 'delete_recipe', { id })).failed).toBe(false)
    expect(await callTool(request, token, 'delete_recipe', { id })).toEqual({
      failed: true,
      text: 'This recipe does not exist',
    })
    await page.reload()
    await expect(page.getByRole('list', { name: 'Recipes' })).toHaveCount(0)
  })

  test('logs water with the name of a container, also for another day', async ({
    page,
    request,
  }) => {
    await page.goto(`${SEPARATE_APP_URL}/containers`)
    await addContainer(page, BOTTLE)
    const drink = { timeZone: TIME_ZONE, container: 'bottle' }

    const forgotten = await callTool(request, token, 'log_water', {
      ...drink,
      date: day(7),
      time: '18:15',
      requestId: '1f0c2a54-7b1e-4d3a-9c55-0a6f3d1e8b21',
    })
    const entry = LoggedWater.parse(JSON.parse(forgotten.text))
    expect(entry).toMatchObject({
      amount: 16,
      date: day(7),
      time: '18:15',
      container: { name: 'Bottle', shape: 'bottle' },
    })

    const moved = await callTool(request, token, 'update_water_entry', {
      id: entry.id,
      timeZone: TIME_ZONE,
      date: day(6),
    })
    expect(LoggedWater.parse(JSON.parse(moved.text))).toEqual({ ...entry, date: day(6) })

    const unknown = await callTool(request, token, 'update_water_entry', {
      id: entry.id,
      timeZone: TIME_ZONE,
      container: 'Mug',
    })
    expect(unknown).toEqual({
      failed: true,
      text: 'They have no container called Mug. They have: Bottle (16 fl oz).',
    })
  })

  test('refuses water without an amount or from the future', async ({ request }) => {
    for (const [input, message] of [
      [{}, 'Send the amount or the name of a container.'],
      [{ amount: 8, date: day(-1) }, 'This has not happened yet. Send a day and time in the past.'],
    ] as const)
      expect(
        await callTool(request, token, 'log_water', {
          ...input,
          timeZone: TIME_ZONE,
          requestId: crypto.randomUUID(),
        }),
      ).toEqual({ failed: true, text: message })
    expect((await logWater(request, token, 8)).failed).toBe(false)
  })

  test('changes a goal from a day on, and the day page follows it', async ({ page, request }) => {
    const goal = { measure: 'calories', type: 'at_most', amount: 1800 }
    const saved = await callTool(request, token, 'set_daily_goal', { startDate: day(0), ...goal })
    expect(saved.text).toBe(JSON.stringify(goal))

    const { text: today } = await callTool(request, token, 'get_goals', { date: day(0) })
    expect(today).toBe(JSON.stringify({ goals: [goal] }))
    const { text: before } = await callTool(request, token, 'get_goals', { date: day(1) })
    expect(before).toBe(JSON.stringify({ goals: [] }))
    await page.goto(SEPARATE_APP_URL)
    await expect(page.getByText('kcal left')).toBeVisible()
    await expect(page.getByText('1,800', { exact: true })).toBeVisible()
  })

  test('logs weight and changes the goal weight', async ({ page, request }) => {
    for (const [ago, weight] of [
      [7, 180],
      [0, 200],
      [0, 176.4],
    ] as const)
      await callTool(request, token, 'log_weigh_in', { date: day(ago), weight })
    expect(await callTool(request, token, 'set_weight_goal', { goalWeight: 180 })).toEqual({
      failed: true,
      text: 'The goal must be below the starting weight, 180 lb.',
    })
    await callTool(request, token, 'set_weight_goal', { goalWeight: 170 })

    const { text } = await callTool(request, token, 'get_weight_log', { from: day(3) })
    expect(text).toBe(
      JSON.stringify({
        weighIns: [{ date: day(0), weight: 176.4 }],
        startingWeight: 180,
        goalWeight: 170,
        lost: 3.6,
        toGo: 6.4,
      }),
    )
    await page.goto(`${SEPARATE_APP_URL}/weight`)
    await expect(page.getByRole('region', { name: 'The way down' })).toContainText('To go6.4 lb')
    const early = await callTool(request, token, 'log_weigh_in', { date: day(-3), weight: 175 })
    expect(early).toEqual({ failed: true, text: 'This day has not come yet.' })
  })
})
