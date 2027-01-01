import type { Locator } from '@playwright/test'
import { expect, test, useSharedSession } from './auth'
import { TIME_ZONE } from './clock'
import { clearMeals, logFood, meals } from './meals'

test.use({ timezoneId: TIME_ZONE })

const layoutOf = async (
  meal: Locator,
): Promise<{
  nameBottom: number
  boxTop: number
  mealTop: number
  mealBottom: number
  mealLeft: number
  rule: number
}> => {
  const name = meal.getByRole('heading')
  const box = meal.locator('[aria-hidden="true"]')
  const nameBox = await name.boundingBox()
  const foodBox = await box.boundingBox()
  const mealBox = await meal.boundingBox()
  if (!nameBox || !foodBox || !mealBox) throw new Error('Missing meal layout')
  const rule = await meal.evaluate((item) => Number.parseFloat(getComputedStyle(item).borderTopWidth))
  return {
    nameBottom: nameBox.y + nameBox.height,
    boxTop: foodBox.y,
    mealTop: mealBox.y,
    mealBottom: mealBox.y + mealBox.height,
    mealLeft: mealBox.x,
    rule,
  }
}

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
    await expect(meals(page).nth(0).getByRole('heading', { name: 'Oatmeal' })).toBeVisible()
    await expect(meals(page).nth(1).getByRole('heading', { name: 'Beef' })).toBeVisible()

    const first = await layoutOf(meals(page).nth(0))
    const second = await layoutOf(meals(page).nth(1))

    expect(first.nameBottom).toBeLessThanOrEqual(first.boxTop)
    expect(second.nameBottom).toBeLessThanOrEqual(second.boxTop)
    expect(second.mealTop).toBeGreaterThanOrEqual(first.mealBottom)
    expect(second.mealLeft).toBe(first.mealLeft)
    expect(first.rule).toBe(0)
    expect(second.rule).toBeGreaterThan(0)
    expect(second.rule).toBeLessThanOrEqual(1)
  })
})
