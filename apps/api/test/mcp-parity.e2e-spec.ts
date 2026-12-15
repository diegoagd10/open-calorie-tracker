import { randomUUID } from 'node:crypto'
import { INSUFFICIENT_SCOPE_MESSAGE, type McpOperation } from '@open-calorie-tracker/shared'
import { expect, it } from 'vite-plus/test'
import { mcpClients } from './mcp-clients.js'
import { chatgpt } from './oauth-clients.js'
import { fakeOpenFoodFacts, NUTELLA_BARCODE } from './open-food-facts.js'

const day = { date: '2026-10-26', timeZone: 'America/New_York' }
const loggedAt = '2026-10-26T13:00:00Z'
const food = { name: 'Toast', quantity: 1, calories: 70, servingSize: 'slice' }
const actions = (id: number) =>
  ({
    log_food: { ...food, loggedAt, requestId: randomUUID() },
    log_water: { amount: 8, loggedAt, requestId: randomUUID() },
    get_meals: day,
    get_food_entry: { id },
    update_food_entry: { id, ...food, calories: 90 },
    get_daily_log: day,
    get_water_entry: { id },
    update_water_entry: { id, amount: 12 },
    log_weight: { ...day, weight: 165 },
    get_weight_history: {},
    create_serving_size: { name: 'cup' },
    list_serving_sizes: {},
    get_product: { barcode: NUTELLA_BARCODE },
    delete_water_entry: { id },
    delete_food_entry: { id },
  }) satisfies Record<McpOperation, object>

const all = Object.keys(actions(1)) as McpOperation[]
const cases: { name: string; operations: McpOperation[]; remaining: string[] }[] = [
  { name: 'food logging alone', remaining: ['food', 'food'], operations: ['log_food'] },
  { name: 'weight history alone', remaining: [], operations: ['get_weight_history'] },
  {
    name: 'water and products',
    remaining: ['water', 'water'],
    operations: ['log_water', 'get_product'],
  },
  {
    name: 'food assistant',
    remaining: ['food', 'food'],
    operations: ['get_meals', 'get_food_entry', 'log_food'],
  },
  { name: 'all tools', remaining: [], operations: all },
]

it.each(cases)(
  'API key and OAuth agree on discovery and direct calls for $name',
  async ({ operations, remaining }) => {
    const { apiKey, oauth, diary } = await mcpClients(operations)
    const listed = await apiKey.list()
    expect(listed.map((tool) => tool.name).sort()).toEqual([...operations].sort())
    expect(await oauth.list()).toEqual(listed)
    const products = fakeOpenFoodFacts()
    try {
      for (const client of [apiKey, oauth]) {
        const inputs = actions(1)
        for (const name of all) {
          const entry = name.includes('water') ? 'water' : 'food'
          const args = inputs[name]
          if ('id' in args) args.id = (await diary(day)).find((row) => row.type === entry)?.id ?? 1
          const result = await client.call(name, args)
          if (!operations.includes(name)) {
            expect(result, name).toMatchObject({
              isError: true,
              content: [{ text: INSUFFICIENT_SCOPE_MESSAGE }],
            })
            continue
          }
          expect(result.isError, name).toBeFalsy()
          expect(result.structuredContent, name).toBeDefined()
          if (name === 'log_food') {
            expect(await client.call(name, args)).toEqual(result)
            expect((await client.call(name, food)).isError).toBe(true)
          }
        }
      }
    } finally {
      products.mockRestore()
    }
    const entries = await diary(day)
    expect(entries.map((row) => row.type)).toEqual(remaining)
  },
)

it('disconnecting ChatGPT preserves a key and revoking that key stops new calls', async () => {
  const { apiKey, oauth, revokeKey, revokeOAuth } = await mcpClients(['get_meals'], chatgpt)
  expect(await oauth.list()).toEqual(await apiKey.list())
  expect(await revokeOAuth()).toBe(200)
  expect(await oauth.status()).toBe(401)
  expect(await apiKey.status()).toBe(200)
  await revokeKey()
  expect(await apiKey.status()).toBe(401)
})
