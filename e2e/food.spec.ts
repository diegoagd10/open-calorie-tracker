import { randomUUID } from 'node:crypto'
import type { Disposable, Locator, Page, Route } from '@playwright/test'
import { REQUEST_FAILURES, expect, holdPosts, postsFrom, test, useSharedSession } from './auth'
import { DAY_MS, TIME_ZONE, installClock, midnight } from './clock'
import type { Ingredient } from './ingredient.model'
import { Meal } from './meal.model'
import { Problem } from './problem.model'
import { FAILED_MESSAGE, UNDO_MS, button, field, suggestions } from './page'
import { loseAnswer, newRequest } from './requests'
import { meals, nutrients } from './meals'

const NO_FOOD = 'No food yet.'
const MEASURE_MESSAGE = 'Enter 0 to 100,000 with up to two decimal places.'
const SERVINGS_MESSAGE = 'Enter 0.01 to 100 with up to two decimal places.'

test.use({ timezoneId: TIME_ZONE })

const OATMEAL: Ingredient = {
  name: 'Oatmeal',
  servingSize: '40 g',
  quantity: 1.5,
  calories: 152,
  protein: 5.3,
  carbohydrate: 27,
  fat: 2.6,
  fiber: 4,
}
const TOMATO: Ingredient = {
  name: 'Tomato',
  servingSize: '1 slice',
  quantity: 2,
  calories: 4,
  protein: 0.2,
  carbohydrate: 0.8,
  fat: 0,
}
const BEEF: Ingredient = {
  name: 'Beef',
  servingSize: '100 g',
  quantity: 1.5,
  calories: 250,
  protein: 26,
  carbohydrate: 0,
  fat: 15,
  sodium: 72,
}
const CHEESE: Ingredient = {
  name: 'Cheese',
  servingSize: '1 slice',
  quantity: 1,
  calories: 113,
  protein: 7,
  carbohydrate: 0.4,
  fat: 9.3,
}

const minuteOfToday = (minute: number): string =>
  new Date(midnight(0) + minute * 60 * 1000).toISOString()

const logMeal = async (
  page: Page,
  ingredients: Ingredient[],
  minute: number,
  name?: string,
  id: string = randomUUID(),
): Promise<Meal> => {
  const answer = await page.request.post('/api/meals', {
    data: {
      id,
      ingredients,
      tap: {
        at: minuteOfToday(minute),
        date: Temporal.Now.plainDateISO(TIME_ZONE).toString(),
        timeZone: TIME_ZONE,
      },
      ...(name !== undefined && { name }),
    },
    headers: newRequest(),
  })
  expect(answer.status()).toBe(201)
  return Meal.parse(await answer.json())
}

const deleteMeal = async (page: Page, id: string): Promise<number> =>
  (await page.request.delete(`/api/meals/${id}`, { headers: newRequest() })).status()

const food = (page: Page): Locator => page.getByRole('region', { name: 'Food', exact: true })

const mealLink = (page: Page, name: string): Locator =>
  meals(page).getByRole('link', { name: new RegExp(`^${name}, `) })

const messages = (page: Page): Locator =>
  page.getByRole('list', { name: 'Messages' }).getByRole('listitem')

const expectCalories = (page: Page, calories: string): Promise<void> =>
  expect(nutrients(page).getByText(`${calories} kcal`, { exact: true })).toBeVisible()

const expectFood = async (page: Page, texts: string[], calories: string): Promise<void> => {
  for (const reload of [false, true]) {
    if (reload) await page.reload()
    await expect(meals(page)).toHaveCount(texts.length)
    if (texts.length) await expect(meals(page)).toContainText(texts)
    await expectCalories(page, calories)
  }
}

const clearMeals = async (page: Page): Promise<void> => {
  await expect(food(page)).toBeVisible()
  for (const link of await meals(page).getByRole('link').all()) {
    const id = (await link.getAttribute('href'))?.split('/').at(-1) ?? ''
    expect(await deleteMeal(page, id)).toBe(204)
  }
  await page.reload()
  await expect(food(page).getByText(NO_FOOD)).toBeVisible()
}

const routeFood = (
  page: Page,
  method: string,
  handle: (route: Route) => Promise<void>,
): Promise<Disposable> =>
  page.route('**/api/meal**', (route) =>
    route.request().method() === method ? handle(route) : route.fallback(),
  )

const FAILURES: typeof REQUEST_FAILURES = [
  ...REQUEST_FAILURES,
  ['loses its answer after the server saved it', loseAnswer],
]

const type = async (page: Page, text: string): Promise<void> => {
  await field(page, 'Add food, water or weight').click()
  await field(page, 'Add food, water or weight').fill(text)
}

const openMeal = async (page: Page, name: string): Promise<void> => {
  await mealLink(page, name).click()
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
}

const logAgain = async (page: Page): Promise<void> => {
  await type(page, 'oatmeal')
  await suggestions(page).filter({ hasText: '1.5 × 40 g' }).click()
}

test.describe('food', () => {
  test.beforeEach(async ({ page }) => {
    await useSharedSession(page)
    await clearMeals(page)
  })

  test('starts the day with no food and no calories', async ({ page }) => {
    await expectCalories(page, '0')
    await expect(meals(page)).toHaveCount(0)
  })

  test('adds up the calories and nutrients of the day', async ({ page }) => {
    await logMeal(page, [OATMEAL], 1)
    await logMeal(page, [BEEF, TOMATO], 2, 'Burger')
    await page.reload()

    await expect(meals(page)).toContainText(['Oatmeal', 'Burger'])
    await expect(meals(page)).toContainText(['228 kcal · 12:01 AM', '383 kcal · 12:02 AM'])
    await expectCalories(page, '611')
    await expect(nutrients(page).getByRole('listitem')).toContainText([
      'Protein 47 g',
      'Carbs 42 g',
      'Fat 26 g',
      'Fiber 6 g',
      'Sugar 0 g',
      'Sodium 108 mg',
    ])
  })

  test.describe('a new food', () => {
    test.beforeEach(async ({ page }) => {
      await type(page, 'Lentil soup')
      await suggestions(page).filter({ hasText: 'New food “Lentil soup”' }).click()
      await expect(page.getByRole('heading', { level: 1, name: 'New food' })).toBeVisible()
      await expect(field(page, 'Food')).toHaveValue('Lentil soup')
    })

    test('is logged with what its label says', async ({ page }) => {
      await field(page, 'Serving size').fill('1 bowl')
      await field(page, 'Servings').fill('2')
      await field(page, 'Calories (kcal)').fill('180,5')
      await field(page, 'Protein (g)').fill('9.25')
      await button(page, 'Add food').click()

      await expect(page).toHaveURL('/')
      await expectFood(page, ['Lentil soup'], '361')
      await expect(nutrients(page).getByRole('listitem').first()).toContainText('Protein 19 g')
    })

    for (const { name, value, message } of [
      { name: 'Food', value: ' ', message: 'Type the name of the food.' },
      { name: 'Servings', value: '0', message: SERVINGS_MESSAGE },
      { name: 'Servings', value: '100.01', message: SERVINGS_MESSAGE },
      { name: 'Calories (kcal)', value: '', message: MEASURE_MESSAGE },
      { name: 'Calories (kcal)', value: '1.234', message: MEASURE_MESSAGE },
      { name: 'Fat (g)', value: 'none', message: MEASURE_MESSAGE },
    ]) {
      test(`rejects "${value}" in ${name} without sending it`, async ({ page }) => {
        const posts = postsFrom(page)
        await field(page, 'Calories (kcal)').fill('180')
        await field(page, name).fill(value)

        await button(page, 'Add food').click()

        await expect(page.getByText(message)).toBeVisible()
        await expect(field(page, name)).toHaveAttribute('aria-invalid', 'true')
        expect(posts).toEqual([])
      })
    }
  })

  test.describe('a food eaten before', () => {
    test.beforeEach(async ({ page }) => {
      await logMeal(page, [OATMEAL], 1)
      await page.reload()
      await expect(meals(page)).toHaveCount(1)
    })

    test('is logged again with one tap', async ({ page }) => {
      await logAgain(page)

      await expect(suggestions(page)).toHaveCount(0)
      await expectFood(page, ['Oatmeal', 'Oatmeal'], '456')
    })

    test('takes the servings typed before its name', async ({ page }) => {
      await type(page, '3 oatmeal')
      await suggestions(page).filter({ hasText: '3 × 40 g' }).click()

      await expectFood(page, ['228 kcal', '456 kcal'], '684')
    })

    test('counts every quick tap before the server answers', async ({ page }) => {
      const posts = postsFrom(page)
      const release = await holdPosts(page)

      await logAgain(page)
      await logAgain(page)

      await expectCalories(page, '684')
      await expect(meals(page).filter({ hasText: 'Saving…' })).toHaveCount(2)
      release()
      await expect(meals(page).getByRole('link')).toHaveCount(3)
      await expectFood(page, ['Oatmeal', 'Oatmeal', 'Oatmeal'], '684')
      expect(posts).toHaveLength(2)
    })

    for (const [name, fail] of FAILURES) {
      test(`offers to retry when its request ${name}`, async ({ page }) => {
        const failing = await routeFood(page, 'POST', fail)
        await logAgain(page)
        await expect(meals(page).filter({ hasText: 'Not saved' })).toHaveCount(1)
        await expectCalories(page, '228')
        await failing.dispose()

        await button(meals(page), 'Retry').click()

        await expect(meals(page).filter({ hasText: 'Not saved' })).toHaveCount(0)
        await expectFood(page, ['Oatmeal', 'Oatmeal'], '456')
      })
    }

    test('goes away with Dismiss when it was not saved', async ({ page }) => {
      await routeFood(page, 'POST', (route) => route.abort())
      await logAgain(page)
      await expect(meals(page).filter({ hasText: 'Not saved' })).toHaveCount(1)

      await button(meals(page), 'Dismiss').click()

      await expectFood(page, ['Oatmeal'], '228')
    })

    test('is sent again when the page closed before the request arrived', async ({ page }) => {
      const stuck = await routeFood(page, 'POST', () => new Promise(() => undefined))
      await logAgain(page)
      await expect(meals(page).filter({ hasText: 'Saving…' })).toHaveCount(1)

      await page.reload()

      await expect(meals(page).filter({ hasText: 'Saving…' })).toHaveCount(1)
      await stuck.dispose()
      await expect(meals(page).getByRole('link')).toHaveCount(2)
      await expectFood(page, ['Oatmeal', 'Oatmeal'], '456')
    })

    test('stays in the day of the tap when midnight passes before Retry', async ({ page }) => {
      await installClock(page, midnight(1) - 60_000)
      await page.reload()
      await expect(meals(page)).toHaveCount(1)
      const failing = await routeFood(page, 'POST', (route) => route.abort())
      await logAgain(page)
      await expect(meals(page).filter({ hasText: 'Not saved' })).toHaveCount(1)
      await failing.dispose()

      await page.clock.fastForward(60_000)

      await expect(meals(page)).toHaveCount(1)
      await expect(meals(page)).toContainText('11:59 PM')
      await expectCalories(page, '0')
      const saved = page.waitForResponse((answer) => answer.request().method() === 'POST')
      await button(meals(page), 'Retry').click()
      const loggedAt = new Date(Meal.parse(await (await saved).json()).loggedAt).getTime()
      expect(loggedAt).toBeGreaterThanOrEqual(midnight(1) - 60_000)
      expect(loggedAt).toBeLessThan(midnight(1))
      await expect(food(page).getByText(NO_FOOD)).toBeVisible()
    })
  })

  test.describe('changing an ingredient', () => {
    test.beforeEach(async ({ page }) => {
      await logMeal(page, [BEEF, CHEESE], 1, 'Burger')
      await page.reload()
      await openMeal(page, 'Burger')
      await expect(page.getByText('488 kcal', { exact: true })).toBeVisible()
      await button(page, 'Change Beef').click()
    })

    test('saves new servings and calories', async ({ page }) => {
      await expect(field(page, 'Servings')).toHaveValue('1.5')
      await field(page, 'Servings').fill('2')
      await field(page, 'Calories (kcal)').fill('200')

      await button(page, 'Save').click()

      await expect(button(page, 'Save')).toHaveCount(0)
      await expect(page.getByText('513 kcal', { exact: true })).toBeVisible()
      await page.goto('/')
      await expectFood(page, ['Burger'], '513')
    })

    test('forgets the sodium when its field is cleared', async ({ page }) => {
      await expect(field(page, 'Sodium (mg)')).toHaveValue('72')
      await field(page, 'Sodium (mg)').fill('')

      await button(page, 'Save').click()

      await expect(button(page, 'Save')).toHaveCount(0)
      await page.reload()
      await button(page, 'Change Beef').click()
      await expect(field(page, 'Sodium (mg)')).toHaveValue('')
      await expect(field(page, 'Protein (g)')).toHaveValue('26')
    })

    test('rejects an invalid number', async ({ page }) => {
      await field(page, 'Calories (kcal)').fill('-1')

      await button(page, 'Save').click()

      await expect(page.getByText(MEASURE_MESSAGE)).toBeVisible()
      await button(page, 'Cancel').click()
      await expect(page.getByText('488 kcal', { exact: true })).toBeVisible()
    })

    for (const [name, fail] of FAILURES) {
      test(`keeps what was typed when the request ${name}`, async ({ page }) => {
        const failing = await routeFood(page, 'PATCH', fail)
        await field(page, 'Calories (kcal)').fill('200')

        await button(page, 'Save').click()

        await expect(page.getByRole('main').getByRole('alert')).toHaveText(FAILED_MESSAGE)
        await expect(field(page, 'Calories (kcal)')).toHaveValue('200')
        await failing.dispose()
        await field(page, 'Calories (kcal)').fill('300')
        await button(page, 'Save').click()
        await expect(button(page, 'Save')).toHaveCount(0)
        await expect(page.getByText('563 kcal', { exact: true })).toBeVisible()
        await page.reload()
        await expect(page.getByText('563 kcal', { exact: true })).toBeVisible()
      })
    }
  })

  test.describe('deleting', () => {
    test.beforeEach(async ({ page }) => {
      await logMeal(page, [OATMEAL], 1)
      await logMeal(page, [BEEF, CHEESE], 2, 'Burger')
      await installClock(page)
      await page.reload()
      await expectCalories(page, '716')
    })

    test('removes a meal five seconds after Delete', async ({ page }) => {
      await openMeal(page, 'Burger')
      await button(page, 'Delete').click()
      await expect(page).toHaveURL('/')
      await expect(messages(page)).toContainText(['Deleted Burger'])
      await expect(meals(page)).toHaveCount(1)
      await expectCalories(page, '228')
      const deleted = page.waitForResponse((answer) => answer.request().method() === 'DELETE')

      await page.clock.fastForward(UNDO_MS)

      expect((await deleted).status()).toBe(204)
      await expect(messages(page)).toHaveCount(0)
      await expectFood(page, ['Oatmeal'], '228')
    })

    test('keeps a meal after Undo', async ({ page }) => {
      await openMeal(page, 'Burger')
      await button(page, 'Delete').click()

      await button(messages(page), 'Undo').click()

      await page.clock.fastForward(UNDO_MS)
      await expectFood(page, ['Oatmeal', 'Burger'], '716')
    })

    test('finishes when the page closes before the five seconds end', async ({ page }) => {
      await openMeal(page, 'Burger')
      await button(page, 'Delete').click()
      await expect(button(messages(page), 'Undo')).toBeVisible()

      await page.reload()

      await expect(button(messages(page), 'Undo')).toBeVisible()
      const deleted = page.waitForResponse((answer) => answer.request().method() === 'DELETE')
      await page.clock.fastForward(UNDO_MS)
      await deleted
      await expectFood(page, ['Oatmeal'], '228')
    })

    for (const [name, fail] of FAILURES) {
      test(`offers to retry when the request ${name}`, async ({ page }) => {
        const failing = await routeFood(page, 'DELETE', fail)
        await openMeal(page, 'Burger')
        await button(page, 'Delete').click()
        await expect(page).toHaveURL('/')
        await page.clock.fastForward(UNDO_MS)
        await expect(messages(page)).toContainText(['Burger was not deleted'])
        await failing.dispose()

        await button(messages(page), 'Retry').click()

        await expect(messages(page)).toHaveCount(0)
        await expectFood(page, ['Oatmeal'], '228')
      })
    }

    test('takes one ingredient off a meal', async ({ page }) => {
      await openMeal(page, 'Burger')
      await button(page, 'Change Cheese').click()

      await button(page, 'Delete').click()

      await expect(messages(page)).toContainText(['Deleted Cheese'])
      await expect(page.getByRole('heading', { level: 1, name: 'Beef' })).toBeVisible()
      const deleted = page.waitForResponse((answer) => answer.request().method() === 'DELETE')
      await page.clock.fastForward(UNDO_MS)
      expect((await deleted).status()).toBe(204)
      await page.goto('/')
      await expectFood(page, ['Oatmeal', 'Beef'], '603')
    })
  })

  test.describe('joining', () => {
    test.beforeEach(async ({ page }) => {
      await logMeal(page, [TOMATO], 1)
      await logMeal(page, [BEEF], 2)
      await logMeal(page, [CHEESE], 3)
      await page.reload()
      await expectFood(page, ['Tomato', 'Beef', 'Cheese'], '496')
    })

    const dropOn = async (page: Page, dragged: string, target: string): Promise<void> => {
      const source = mealLink(page, dragged)
      const destination = mealLink(page, target)
      await source.scrollIntoViewIfNeeded()
      await destination.scrollIntoViewIfNeeded()
      await source.dragTo(destination)
    }

    const joinByDragging = async (page: Page): Promise<void> => {
      await dropOn(page, 'Beef', 'Tomato')
      const dialog = page.getByRole('dialog', { name: 'Join in one meal' })
      await field(dialog, 'Meal name').fill('Burger')
      await button(dialog, 'Join').click()
      await expect(dialog).toHaveCount(0)
    }

    test('puts two foods in one meal by dragging one onto the other', async ({ page }) => {
      await joinByDragging(page)

      await expect(messages(page)).toContainText(['Joined in Burger'])
      await expectFood(page, ['Burger383 kcal · 12:01 AM', 'Cheese'], '496')
    })

    test('asks for no name when dropping onto a meal that has one', async ({ page }) => {
      await joinByDragging(page)
      await expect(mealLink(page, 'Burger')).toBeVisible()

      await dropOn(page, 'Cheese', 'Burger')

      await expect(meals(page)).toHaveCount(1)
      await expectFood(page, ['Burger496 kcal · 12:01 AM'], '496')
    })

    test('asks for the name of the meal', async ({ page }) => {
      await dropOn(page, 'Beef', 'Tomato')
      const dialog = page.getByRole('dialog', { name: 'Join in one meal' })

      await button(dialog, 'Join').click()

      await expect(dialog.getByText('Type a name for the meal.')).toBeVisible()
      await button(dialog, 'Cancel').click()
      await expectFood(page, ['Tomato', 'Beef', 'Cheese'], '496')
    })

    test('puts everything back with Undo, each food with its time', async ({ page }) => {
      await joinByDragging(page)
      await expect(messages(page)).toContainText(['Joined in Burger'])

      await button(messages(page), 'Undo').click()

      await expect(meals(page)).toHaveCount(3)
      await expect(meals(page).getByRole('link')).toHaveCount(3)
      await expect(messages(page)).toHaveCount(0)
      await expectFood(page, ['12:01 AM', '12:02 AM', '12:03 AM'], '496')
      await expect(meals(page)).toContainText(['Tomato', 'Beef', 'Cheese'])
    })

    for (const [name, fail] of FAILURES) {
      test(`offers to retry when the request ${name}`, async ({ page }) => {
        const failing = await routeFood(page, 'PUT', fail)
        await joinByDragging(page)
        await expect(messages(page)).toContainText(['Your meals were not changed'])
        await failing.dispose()

        await button(messages(page), 'Retry').click()

        await expect(messages(page)).toContainText(['Joined in Burger'])
        await expectFood(page, ['Burger', 'Cheese'], '496')
      })
    }

    test('joins the foods picked from a meal, without dragging', async ({ page }) => {
      await openMeal(page, 'Tomato')
      await page.getByRole('link', { name: 'Join with…' }).click()
      await expect(page.getByRole('heading', { level: 1, name: 'Join foods' })).toBeVisible()
      await expect(button(page, 'Tomato')).toHaveAttribute('aria-pressed', 'true')
      await expect(button(page, 'Join')).toBeDisabled()
      await button(page, 'Beef').click()
      await button(page, 'Cheese').click()
      await field(page, 'Meal name').fill('Burger')

      await button(page, 'Join').click()

      await expect(page).toHaveURL('/')
      await expect(messages(page)).toContainText(['Joined in Burger'])
      await expectFood(page, ['Burger'], '496')
    })

    test('splits a meal into its foods', async ({ page }) => {
      await joinByDragging(page)
      await expect(messages(page)).toContainText(['Joined in Burger'])
      await openMeal(page, 'Burger')

      await button(page, 'Split the meal').click()

      await expect(page).toHaveURL('/')
      await expect(messages(page)).toContainText(['Split Burger'])
      await expect(meals(page).getByRole('link')).toHaveCount(3)
      await page.reload()
      for (const name of ['Tomato', 'Beef', 'Cheese'])
        await expect(mealLink(page, name)).toBeVisible()
      await expectCalories(page, '496')
    })

    test('takes one food out of a meal', async ({ page }) => {
      await logMeal(page, [BEEF, CHEESE, TOMATO], 4, 'Big burger')
      await page.reload()
      await openMeal(page, 'Big burger')
      await button(page, 'Change Tomato').click()

      await button(page, 'Take out of the meal').click()

      await expect(messages(page)).toContainText(['Tomato is on its own now'])
      await expect(button(page, 'Change Tomato')).toHaveCount(0)
      await page.goto('/')
      await expect(mealLink(page, 'Tomato')).toHaveCount(2)
      await expect(mealLink(page, 'Big burger')).toContainText('488 kcal')
    })
  })

  test('goes back to the day when the meal no longer exists', async ({ page }) => {
    await page.goto(`/meals/${randomUUID()}`)

    await expect(page).toHaveURL('/')
    await expect(food(page)).toBeVisible()
  })

  test.describe('meals API', () => {
    test('saves a meal once even with another request id', async ({ page }) => {
      const id = randomUUID()
      const saved = await logMeal(page, [OATMEAL], 1, undefined, id)
      const repeated = await logMeal(page, [BEEF], 2, undefined, id)

      expect(saved).toMatchObject({ id, name: null, loggedAt: minuteOfToday(1) })
      expect(saved.ingredients).toMatchObject([OATMEAL])
      expect(repeated).toEqual(saved)
      await page.reload()
      await expectFood(page, ['Oatmeal'], '228')
    })

    test('saves a meal once when its requests overlap', async ({ page }) => {
      const id = randomUUID()
      const [first, ...others] = await Promise.all(
        Array.from({ length: 8 }, () => logMeal(page, [OATMEAL], 1, undefined, id)),
      )

      for (const other of others) expect(other).toEqual(first)
      await page.reload()
      await expectFood(page, ['Oatmeal'], '228')
    })

    test('adds up two decimals without losing any', async ({ page }) => {
      const tenth = { ...TOMATO, quantity: 0.1, calories: 0.1 }
      await logMeal(
        page,
        Array.from({ length: 50 }, () => tenth),
        1,
        'Crumbs',
      )
      await page.reload()

      await expectFood(page, ['Crumbs1 kcal'], '1')
    })

    test('changes only what an edit sends', async ({ page }) => {
      const { ingredients } = await logMeal(page, [BEEF], 1)
      const [beef] = ingredients
      const answer = await page.request.patch(`/api/meal-ingredients/${beef?.id}`, {
        data: { calories: 200.25 },
        headers: newRequest(),
      })

      expect(answer.status()).toBe(200)
      await page.reload()
      await expectFood(page, ['300 kcal'], '300')
    })

    test('keeps a serving of up to 100 characters and refuses a longer one', async ({ page }) => {
      const longest = 'a'.repeat(100)
      const { ingredients } = await logMeal(page, [{ ...BEEF, servingSize: longest }], 1)
      const [beef] = ingredients
      expect(beef?.servingSize).toBe(longest)

      const answer = await page.request.patch(`/api/meal-ingredients/${beef?.id}`, {
        data: { servingSize: `${longest}a` },
        headers: newRequest(),
      })

      expect(answer.status()).toBe(400)
      await page.reload()
      await expectFood(page, ['375 kcal'], '375')
    })

    test('answers 400 to an edit that changes nothing', async ({ page }) => {
      const { ingredients } = await logMeal(page, [BEEF], 1)
      const [beef] = ingredients
      const answer = await page.request.patch(`/api/meal-ingredients/${beef?.id}`, {
        data: {},
        headers: newRequest(),
      })

      expect(answer.status()).toBe(400)
      await page.reload()
      await expectFood(page, ['375 kcal'], '375')
    })

    test('changes the name and the time of a meal', async ({ page }) => {
      const { id } = await logMeal(page, [BEEF, TOMATO], 1, 'Burger')

      const answer = await page.request.patch(`/api/meals/${id}`, {
        data: { name: 'Big burger', loggedAt: minuteOfToday(5) },
        headers: newRequest(),
      })

      expect(answer.status()).toBe(200)
      expect(Meal.parse(await answer.json())).toMatchObject({
        id,
        name: 'Big burger',
        loggedAt: minuteOfToday(5),
        isNew: false,
      })
      await page.reload()
      await expectFood(page, ['Big burger383 kcal · 12:05 AM'], '383')
    })

    for (const { problem, data, status } of [
      { problem: 'that changes nothing', data: {}, status: 400 },
      { problem: 'without a name', data: { name: '' }, status: 400 },
      { problem: 'that marks it as new', data: { isNew: true }, status: 400 },
      {
        problem: 'to a day that has not begun',
        data: { loggedAt: new Date(Date.now() + 2 * DAY_MS).toISOString() },
        status: 400,
      },
    ]) {
      test(`answers ${status} to a meal edit ${problem}`, async ({ page }) => {
        const { id } = await logMeal(page, [BEEF], 1)

        const answer = await page.request.patch(`/api/meals/${id}`, {
          data,
          headers: newRequest(),
        })

        expect(answer.status()).toBe(status)
        await page.reload()
        await expectFood(page, ['Beef375 kcal · 12:01 AM'], '375')
      })
    }

    test('answers 404 to an edit of a meal that does not exist', async ({ page }) => {
      const answer = await page.request.patch(`/api/meals/${randomUUID()}`, {
        data: { isNew: false },
        headers: newRequest(),
      })

      expect(answer.status()).toBe(404)
    })

    test('puts the ingredients of an arrangement in one meal', async ({ page }) => {
      const tomato = await logMeal(page, [TOMATO], 1)
      const beef = await logMeal(page, [BEEF], 2)
      const ingredientIds = [tomato, beef].flatMap(({ ingredients }) =>
        ingredients.map(({ id }) => id),
      )

      const answer = await page.request.put('/api/meals/arrangement', {
        data: {
          meals: [{ id: tomato.id, name: 'Salad', loggedAt: tomato.loggedAt, ingredientIds }],
        },
        headers: newRequest(),
      })

      expect(answer.status()).toBe(200)
      await page.reload()
      await expectFood(page, ['Salad383 kcal · 12:01 AM'], '383')
    })

    for (const { problem, data, errors } of [
      { problem: 'no ingredients', data: { ingredients: [] }, errors: [{ field: 'ingredients' }] },
      {
        problem: 'negative calories',
        data: { ingredients: [{ ...TOMATO, calories: -1 }] },
        errors: [{ field: 'ingredients.0.calories' }],
      },
      {
        problem: 'three decimals',
        data: { ingredients: [{ ...TOMATO, quantity: 1.005 }] },
        errors: [{ field: 'ingredients.0.quantity' }],
      },
      {
        problem: 'an id that is not a UUID',
        data: { id: 'tomato' },
        errors: [{ field: 'id' }],
      },
      {
        problem: 'an unknown time zone',
        data: { tap: { at: minuteOfToday(1), date: '2026-12-24', timeZone: 'Mars/Olympus' } },
        errors: [{ field: 'tap' }],
      },
    ]) {
      test(`answers 400 to a meal with ${problem}`, async ({ page }) => {
        const answer = await page.request.post('/api/meals', {
          data: {
            id: randomUUID(),
            ingredients: [TOMATO],
            tap: { at: minuteOfToday(1), date: '2026-12-24', timeZone: TIME_ZONE },
            ...data,
          },
          headers: newRequest(),
        })

        expect(answer.status()).toBe(400)
        expect(Problem.parse(await answer.json())).toMatchObject({ code: 'invalid_input', errors })
        await page.reload()
        await expect(food(page).getByText(NO_FOOD)).toBeVisible()
      })
    }

    test('answers 400 to an ingredient placed in two meals', async ({ page }) => {
      const { id, name, loggedAt, ingredients } = await logMeal(page, [TOMATO, BEEF], 1)
      const group = { name, loggedAt, ingredientIds: ingredients.map((one) => one.id) }

      const answer = await page.request.put('/api/meals/arrangement', {
        data: {
          meals: [
            { ...group, id },
            { ...group, id: randomUUID() },
          ],
        },
        headers: newRequest(),
      })

      expect(answer.status()).toBe(400)
      await page.reload()
      await expectFood(page, ['Tomato, Beef'], '383')
    })

    test('answers 400 to an arrangement on a day that has not begun', async ({ page }) => {
      const { id, name, ingredients } = await logMeal(page, [TOMATO, BEEF], 1)
      const loggedAt = new Date(Date.now() + 2 * DAY_MS).toISOString()

      const answer = await page.request.put('/api/meals/arrangement', {
        data: {
          meals: [{ id, name, loggedAt, ingredientIds: ingredients.map((one) => one.id) }],
        },
        headers: newRequest(),
      })

      expect(answer.status()).toBe(400)
      expect(Problem.parse(await answer.json())).toMatchObject({
        code: 'invalid_input',
        errors: [{ field: 'loggedAt', detail: 'Send a day that has begun' }],
      })
      await page.reload()
      await expectFood(page, ['Tomato, Beef383 kcal · 12:01 AM'], '383')
    })

    for (const { method, path, data } of [
      { method: 'DELETE', path: `/api/meals/${randomUUID()}`, data: undefined },
      { method: 'DELETE', path: '/api/meals/tomato', data: undefined },
      { method: 'DELETE', path: '/api/meal-ingredients/999999', data: undefined },
      { method: 'DELETE', path: '/api/meal-ingredients/tomato', data: undefined },
      { method: 'PATCH', path: '/api/meal-ingredients/999999', data: { calories: 1 } },
      {
        method: 'PUT',
        path: '/api/meals/arrangement',
        data: {
          meals: [
            {
              id: randomUUID(),
              name: null,
              loggedAt: minuteOfToday(1),
              ingredientIds: [999_999],
            },
          ],
        },
      },
    ]) {
      test(`answers 404 to ${method} ${path.replace(/[\da-f-]{36}/, '[unknown]')}`, async ({
        page,
      }) => {
        const answer = await page.request.fetch(path, { method, data, headers: newRequest() })

        expect(answer.status()).toBe(404)
        expect(Problem.parse(await answer.json()).code).toBe('not_found')
      })
    }
  })

  test('keeps the food pages private', async ({ page, context }) => {
    const { id } = await logMeal(page, [OATMEAL], 1)
    await context.clearCookies()

    for (const path of ['/new-food', `/meals/${id}`, `/meals/${id}/join`]) {
      await page.goto(path)
      await expect(page).toHaveURL('/login')
    }
  })

  test('starts an empty day at midnight', async ({ page }) => {
    await logMeal(page, [OATMEAL], 1)
    await installClock(page)
    await page.reload()
    await expectCalories(page, '228')

    await page.clock.fastForward(DAY_MS)

    await expect(food(page).getByText(NO_FOOD)).toBeVisible()
    await expectCalories(page, '0')
  })
})
