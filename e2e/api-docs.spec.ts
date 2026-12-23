import { expect, logIn, test } from './auth'
import { OpenApiDocument } from './open-api-document.model'

test.describe('API documentation', () => {
  test.beforeEach(async ({ page }) => {
    await logIn(page)
  })

  test('serves the contract with the water operations', async ({ page }) => {
    const answer = await page.request.get('/api/openapi.json')

    expect(answer.status()).toBe(200)
    const { paths } = OpenApiDocument.parse(await answer.json())
    expect(Object.keys(paths['/api/water-entries'] ?? {})).toEqual(['post'])
    expect(Object.keys(paths['/api/water-entries/{id}'] ?? {})).toEqual(['patch', 'delete'])
  })

  test('serves the documentation page', async ({ page }) => {
    const answer = await page.request.get('/api/docs')

    expect(answer.status()).toBe(200)
    expect(answer.headers()['content-type']).toBe('text/html; charset=utf-8')
    expect(await answer.text()).toContain('/api/openapi.json')
  })
})
