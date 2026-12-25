import { randomUUID } from 'node:crypto'
import type { Locator, Page } from '@playwright/test'
import { expect, homeTitle, routePosts, test, useSharedSession } from './auth'
import { clearMeals, logFood } from './meals'
import { composer, pageTitle } from './water'

const FAILED_MESSAGE = 'Something went wrong. Please try again later.'

test.use({ timezoneId: 'America/Chicago' })

const button = (scope: Page | Locator, name: string): Locator =>
  scope.getByRole('button', { name, exact: true })

const meals = (page: Page): Locator =>
  page.getByRole('list', { name: 'Meals' }).getByRole('listitem')

const recipes = (page: Page): Locator =>
  page.getByRole('list', { name: 'Recipes' }).getByRole('listitem')

const openRecipes = async (page: Page): Promise<void> => {
  await page.goto('/recipes')
  await expect(pageTitle(page, 'Recipes')).toBeVisible()
}

const saveAsRecipe = async (page: Page, id: string, name: string): Promise<void> => {
  await page.goto(`/meals/${id}`)
  await button(page, 'Save as a recipe').click()
  await expect(page.getByText(`${name} is one of your recipes.`)).toBeVisible()
}

const clearRecipes = async (page: Page): Promise<void> => {
  await openRecipes(page)
  for (let left = await recipes(page).count(); left > 0; left--) {
    await recipes(page)
      .first()
      .getByRole('button', { name: /^Delete/ })
      .click()
    await button(page.getByRole('dialog'), 'Delete').click()
    await expect(recipes(page)).toHaveCount(left - 1)
  }
}

const logBowl = async (page: Page): Promise<string> => {
  const first = await logFood(page, 300, { name: 'Chicken' })
  const second = await logFood(page, 200, { name: 'Brown rice' })
  await page.goto(`/meals/${first}`)
  const rows = page.getByRole('button', { name: /^Change/ })
  await expect(rows).toHaveCount(1)
  await page.goto(`/meals/${first}/join`)
  await button(page, 'Brown rice').click()
  await page.getByRole('textbox', { name: 'Meal name' }).fill('Chicken bowl')
  await button(page, 'Join').click()
  await expect(homeTitle(page)).toBeVisible()
  await expect(meals(page)).toHaveCount(1)
  await expect(meals(page)).toContainText(['Chicken bowl'])
  expect(second).not.toBe(first)
  const link = await meals(page).getByRole('link').getAttribute('href')
  return link?.split('/').at(-1) ?? ''
}

test.describe('recipes', () => {
  test.beforeEach(async ({ page }) => {
    await useSharedSession(page)
    await clearRecipes(page)
    await clearMeals(page)
  })

  test('starts empty and says how to save one', async ({ page }) => {
    await page.goto('/settings')
    await page.getByRole('link', { name: 'Recipes 0 saved' }).click()

    await expect(page.getByText('Open a meal and tap “Save as a recipe”.')).toBeVisible()
  })

  test('logs a saved meal again with one tap', async ({ page }) => {
    await saveAsRecipe(page, await logBowl(page), 'Chicken bowl')
    await openRecipes(page)
    await expect(recipes(page)).toContainText(['2 ingredients · 500 kcal'])

    await button(page, 'Log Chicken bowl').click()

    await expect(homeTitle(page)).toBeVisible()
    for (const reload of [false, true]) {
      if (reload) await page.reload()
      await expect(meals(page)).toContainText(['Chicken bowl', 'Chicken bowl'])
      await expect(page.getByText('1,000 kcal')).toBeVisible()
    }
  })

  test('keeps the recipe when its meal changes or is deleted', async ({ page }) => {
    const id = await logBowl(page)
    await saveAsRecipe(page, id, 'Chicken bowl')

    const answer = await page.request.delete(`/api/meals/${id}`, {
      headers: { 'Idempotency-Key': randomUUID() },
    })

    expect(answer.status()).toBe(204)
    await openRecipes(page)
    await expect(recipes(page)).toContainText(['2 ingredients · 500 kcal'])
  })

  test('replaces a recipe with the same name', async ({ page }) => {
    await saveAsRecipe(page, await logFood(page, 100, { name: 'Soup' }), 'Soup')
    await saveAsRecipe(page, await logFood(page, 150, { name: 'soup' }), 'soup')

    await openRecipes(page)

    await expect(recipes(page)).toHaveCount(1)
    await expect(recipes(page)).toContainText(['1 ingredient · 150 kcal'])
  })

  test('is offered in the bar of the day page', async ({ page }) => {
    await saveAsRecipe(page, await logBowl(page), 'Chicken bowl')
    await page.goto('/')
    await composer(page).fill('bowl')

    await page
      .getByRole('list', { name: 'Suggestions' })
      .getByRole('button', { name: /Recipe · 500 kcal/ })
      .click()

    await expect(meals(page)).toContainText(['Chicken bowl', 'Chicken bowl'])
    await expect(page.getByText('1,000 kcal')).toBeVisible()
  })

  test('is logged once when its answer is lost and the user tries again', async ({ page }) => {
    await saveAsRecipe(page, await logFood(page, 100, { name: 'Soup' }), 'Soup')
    await openRecipes(page)
    const failing = await page.route('**/api/meals', async (route) => {
      await route.fetch()
      await route.abort()
    })
    await button(page, 'Log Soup').click()
    await expect(page.getByText('Not saved')).toBeVisible()
    await failing.dispose()

    await button(page, 'Retry').click()

    await expect(page.getByText('Not saved')).toHaveCount(0)
    await page.reload()
    await expect(meals(page)).toHaveCount(2)
  })

  test('asks before deleting, and keeps the meals', async ({ page }) => {
    await saveAsRecipe(page, await logFood(page, 100, { name: 'Soup' }), 'Soup')
    await openRecipes(page)
    await button(page, 'Delete Soup').click()
    await button(page.getByRole('dialog', { name: 'Delete Soup?' }), 'Cancel').click()
    await expect(recipes(page)).toHaveCount(1)
    await button(page, 'Delete Soup').click()

    await button(page.getByRole('dialog'), 'Delete').click()

    await expect(recipes(page)).toHaveCount(0)
    await page.goto('/')
    await expect(meals(page)).toContainText(['Soup'])
  })

  test('says when a recipe could not be saved', async ({ page }) => {
    await page.goto(`/meals/${await logFood(page, 100, { name: 'Soup' })}`)
    const failing = await routePosts(page, (route) => route.fulfill({ status: 500 }))
    await button(page, 'Save as a recipe').click()
    await expect(page.getByRole('main').getByRole('alert')).toHaveText(FAILED_MESSAGE)
    await failing.dispose()

    await button(page, 'Save as a recipe').click()

    await expect(page.getByText('Soup is one of your recipes.')).toBeVisible()
  })
})

test.describe('without a session', () => {
  for (const path of ['/goals', '/weight', '/recipes']) {
    test(`sends ${path} to the login page`, async ({ page }) => {
      await page.goto(path)

      await expect(page).toHaveURL('/login')
    })
  }
})
