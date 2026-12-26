import type { Locator, Page } from '@playwright/test'

export const FAILED_MESSAGE = 'Something went wrong. Please try again later.'
export const UNDO_MS = 5000

export const button = (scope: Page | Locator, name: string): Locator =>
  scope.getByRole('button', { name, exact: true })

export const field = (scope: Page | Locator, name: string): Locator =>
  scope.getByRole('textbox', { name, exact: true })

export const suggestions = (page: Page): Locator =>
  page.getByRole('list', { name: 'Suggestions' }).getByRole('button')
