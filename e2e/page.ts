import type { Locator, Page } from '@playwright/test'
import { expect } from './auth'
import { pageTitle } from './water'

export const FAILED_MESSAGE = 'Something went wrong. Please try again later.'
export const UNDO_MS = 5000

export const button = (scope: Page | Locator, name: string): Locator =>
  scope.getByRole('button', { name, exact: true })

export const field = (scope: Page | Locator, name: string): Locator =>
  scope.getByRole('textbox', { name, exact: true })

export const suggestions = (page: Page): Locator =>
  page.getByRole('list', { name: 'Suggestions' }).getByRole('button')

export const openPage = async (page: Page, path: string, title: string): Promise<void> => {
  await page.goto(path)
  await expect(pageTitle(page, title)).toBeVisible()
}
