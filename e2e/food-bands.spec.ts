import { expect, test, useSharedSession } from './auth'
import { TIME_ZONE } from './clock'
import { clearMeals, logFood, meals } from './meals'

test.use({ timezoneId: TIME_ZONE })

test.describe('food bands', () => {
  test.beforeEach(async ({ page }) => {
    await useSharedSession(page)
    await clearMeals(page)
  })

  test('puts each meal name above its foods and a thin rule between meals', async ({ page }) => {
    await logFood(page, 228, { name: 'Oatmeal', hour: 8 })
    await logFood(page, 375, { name: 'Beef', hour: 12 })
    await page.reload()
    await expect(meals(page)).toHaveCount(2)

    const first = meals(page).nth(0)
    const second = meals(page).nth(1)
    await expect(first.getByRole('heading', { name: 'Oatmeal' })).toBeVisible()
    await expect(second.getByRole('heading', { name: 'Beef' })).toBeVisible()

    const firstName = await first.getByRole('heading').boundingBox()
    const firstBox = await first.locator('[aria-hidden="true"]').first().boundingBox()
    const firstMeal = await first.boundingBox()
    const secondName = await second.getByRole('heading').boundingBox()
    const secondBox = await second.locator('[aria-hidden="true"]').first().boundingBox()
    const secondMeal = await second.boundingBox()
    if (!firstName || !firstBox || !firstMeal || !secondName || !secondBox || !secondMeal)
      throw new Error('Missing meal layout')

    expect(firstName.y + firstName.height).toBeLessThanOrEqual(firstBox.y)
    expect(secondName.y + secondName.height).toBeLessThanOrEqual(secondBox.y)
    expect(secondMeal.y).toBeGreaterThanOrEqual(firstMeal.y + firstMeal.height - 1)
    expect(secondMeal.x).toBe(firstMeal.x)

    const firstRule = await first.evaluate((item) =>
      Number.parseFloat(getComputedStyle(item).borderTopWidth),
    )
    const secondRule = await second.evaluate((item) =>
      Number.parseFloat(getComputedStyle(item).borderTopWidth),
    )
    expect(firstRule).toBe(0)
    expect(secondRule).toBeGreaterThan(0)
    expect(secondRule).toBeLessThanOrEqual(1)
  })
})
