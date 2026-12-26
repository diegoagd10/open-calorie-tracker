import type { Locator, Page } from '@playwright/test'
import { expect } from './auth'
import type { Container } from './container.model'

export const GLASS: Container = { name: 'Glass', shape: 'Glass', size: '8' }
export const BOTTLE: Container = { name: 'Bottle', shape: 'Bottle', size: '16' }
export const GALLON: Container = { name: 'Gallon', shape: 'Jug', size: '128' }

export const AMOUNT_MESSAGE = 'Enter 0.1 to 128 fl oz with up to one decimal place.'

export const rows = (page: Page): Locator =>
  page.getByRole('list', { name: 'Water you drank' }).getByRole('listitem')

export const total = (page: Page, amount: string): Locator =>
  page.getByText(`${amount} of 64 fl oz`, { exact: true })

export const pageTitle = (page: Page, name: string): Locator =>
  page.getByRole('heading', { level: 1, name })

export const openWater = async (page: Page): Promise<void> => {
  await page.goto('/water')
  await expect(pageTitle(page, 'Water')).toBeVisible()
}

export const openContainers = async (page: Page): Promise<void> => {
  await page.goto('/containers')
  await expect(pageTitle(page, 'My containers')).toBeVisible()
}

export const containers = (page: Page): Locator =>
  page.getByRole('list', { name: 'My containers' }).getByRole('listitem')

export const containerDialog = (page: Page, title: string): Locator =>
  page.getByRole('dialog', { name: title })

export const fillContainer = async (
  dialog: Locator,
  { name, shape, size }: Container,
): Promise<void> => {
  await dialog.getByRole('radio', { name: shape, exact: true }).check()
  await dialog.getByRole('textbox', { name: 'Name' }).fill(name)
  await dialog.getByRole('textbox', { name: 'Size (fl oz)' }).fill(size)
}

export const addContainer = async (page: Page, container: Container): Promise<void> => {
  await page.getByRole('button', { name: 'Add container' }).click()
  const dialog = containerDialog(page, 'New container')
  await fillContainer(dialog, container)
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toHaveCount(0)
}

export const clearContainers = async (page: Page): Promise<void> => {
  await openContainers(page)
  for (let left = await containers(page).count(); left > 0; left--) {
    await containers(page).first().getByRole('button', { name: /^Edit/ }).click()
    await page.getByRole('button', { name: 'Delete container' }).click()
    await expect(containers(page)).toHaveCount(left - 1)
  }
}

export const haveContainers = async (page: Page, wanted: Container[]): Promise<void> => {
  await openContainers(page)
  const shown = await containers(page).allInnerTexts()
  const ready =
    shown.length === wanted.length &&
    wanted.every(({ name, size }, index) => {
      const lines = shown[index]?.split('\n') ?? []
      return lines.includes(name) && lines.includes(`${size} fl oz`)
    })
  if (ready) return
  await clearContainers(page)
  for (const container of wanted) await addContainer(page, container)
}

export const container = (page: Page, name: string): Locator =>
  page.getByRole('button', { name: new RegExp(`^Add ${name}, `) })

export const composer = (page: Page): Locator =>
  page.getByRole('textbox', { name: 'Add food, water or weight' })

export const typeWater = async (page: Page, text: string): Promise<void> => {
  await composer(page).fill(text)
  await composer(page).press('Enter')
}
