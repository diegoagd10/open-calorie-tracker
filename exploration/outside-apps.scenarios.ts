import { generateKeyPairSync, sign } from 'node:crypto'
import type { WaterEntry } from '../app/(daily-log)/_lib/api/models/index.ts'
import { findMeals, logMeal } from '../app/(daily-log)/_lib/meals.ts'
import { findRecipes } from '../app/(daily-log)/_lib/recipes.ts'
import { createWaterEntry, findWaterEntries } from '../app/(daily-log)/_lib/water-entries.ts'
import { allowAreas, disconnectApp } from '../app/(settings)/_lib/connected-apps-actions.ts'
import { findWeight } from '../app/(weight)/_lib/weight.ts'
import { database } from '../app/_shared/_lib/database.ts'
import { goalsOn } from '../app/_shared/_lib/goals.ts'
import {
  goalMeasure,
  goalType,
  jwks,
  oauthClient,
  oauthConsent,
} from '../app/_shared/_lib/schema.ts'
import { setClock } from './clock.ts'
import { TODAY } from './day.ts'
import { succeeds } from './network.ts'
import type { Scenario } from './scenario.model.ts'
import { owner } from './stand-ins.ts'
import { LoggedWater } from './logged-water.model.ts'
import { ToolAnswer } from './tool-answer.model.ts'
import type { ToolInput } from './tool-input.model.ts'

process.env.BETTER_AUTH_URL = 'http://localhost'

const APP = 'https://claude.ai/oauth/mcp-oauth-client-metadata'
const SCOPES = ['food', 'water', 'weight', 'goals'].flatMap((area) => [
  `${area}:read`,
  `${area}:write`,
])
const TIME_ZONE = 'UTC'
const NOON = `${TODAY}T12:00:00Z`
const KEY = 'exploration'
const { publicKey, privateKey } = generateKeyPairSync('ed25519')

const encode = (part: string): string => Buffer.from(part).toString('base64url')

const connectApp = async (): Promise<string> => {
  const db = await database()
  const now = new Date()
  await db.insert(jwks).values({
    id: KEY,
    publicKey: JSON.stringify(publicKey.export({ format: 'jwk' })),
    privateKey: '',
    createdAt: now,
  })
  await db.insert(oauthClient).values({ id: APP, clientId: APP, redirectUris: [] })
  await db.insert(oauthConsent).values({
    id: APP,
    clientId: APP,
    userId: owner.id,
    scopes: SCOPES,
    createdAt: now,
    updatedAt: now,
  })
  const iat = Math.floor(now.getTime() / 1000)
  const content = [
    encode(JSON.stringify({ alg: 'EdDSA', kid: KEY, typ: 'at+jwt' })),
    encode(
      JSON.stringify({
        iss: 'http://localhost/api/auth',
        aud: 'http://localhost/mcp',
        sub: owner.id,
        azp: APP,
        scope: SCOPES.join(' '),
        iat,
        exp: iat + 3600,
      }),
    ),
  ].join('.')
  return `${content}.${sign(null, Buffer.from(content), privateKey).toString('base64url')}`
}

const callTool = async (
  token: string,
  name: string,
  input: ToolInput | string,
): Promise<string | undefined> => {
  let done: string | undefined
  await succeeds(
    fetch('/mcp', {
      method: 'POST',
      headers: {
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"${name}","arguments":${typeof input === 'string' ? input : JSON.stringify(input)}}}`,
    }).then(async (response) => {
      if (response.status === 401) return
      const text = await response.text()
      const message = /^data: (.*)$/m.exec(text)?.[1] ?? text
      const { result } = ToolAnswer.parse(JSON.parse(message))
      if (result && !result.isError) done = result.content[0]?.text
    }),
  )
  return done
}

const EGG = {
  name: 'Egg',
  servingSize: '1 egg',
  quantity: 1,
  calories: 78,
  protein: 6,
  carbohydrate: 1,
  fat: 5,
}

const logEgg = async (): Promise<string> => {
  setClock(NOON)
  const id = crypto.randomUUID()
  const tap = { at: NOON, date: TODAY, timeZone: TIME_ZONE }
  await logMeal(owner.id, { id, ingredients: [EGG], tap })
  return id
}

const withTimeZone = (preview: string): string =>
  preview.replace(/}$/, `,"timeZone":"${TIME_ZONE}"}`)

const savedWater = (): Promise<WaterEntry[]> =>
  findWaterEntries(owner.id, { start: new Date(0), end: new Date(8.64e15) })

const listed = (saved: WaterEntry[]): string =>
  saved.map(({ amount }) => amount).join(', ') || 'nothing'

export const scenarios: Scenario[] = [
  {
    name: 'log_water and its retries',
    rule: 'when it answers with an entry, the log has that entry once',
    run: async (choose, presses) => {
      const token = await connectApp()
      const requestId = crypto.randomUUID()
      let changed = false
      for (let press = 1; press <= presses; press++) {
        const answer = await callTool(token, 'log_water', {
          timeZone: TIME_ZONE,
          amount: 8,
          requestId,
        })
        const saved = await savedWater()
        if (saved.length > 1) return `One drink was logged ${saved.length} times`
        if (answer) {
          const { id, amount } = LoggedWater.parse(JSON.parse(answer))
          return saved[0]?.id === id && saved[0].amount === amount
            ? undefined
            : `The app was told ${amount}, and the log has ${listed(saved)}`
        }
        const [entry] = saved
        if (!entry || changed) continue
        changed = true
        const change = choose('the app also', ['waits', 'changes the entry', 'deletes the entry'])
        if (change === 'changes the entry')
          await callTool(token, 'update_water_entry', {
            timeZone: TIME_ZONE,
            id: entry.id,
            amount: 12,
          })
        if (change === 'deletes the entry')
          await callTool(token, 'delete_water_entry', { id: entry.id })
      }
      return undefined
    },
  },
  {
    name: 'update_water_entry and its retries',
    rule: 'when it answers with an entry, the log has the amount it was told',
    run: async (choose, presses) => {
      const token = await connectApp()
      const { id } = await createWaterEntry(owner.id, { amount: 8 })
      for (let press = 1; press <= presses; press++) {
        const amount = choose('amount', [10, 12])
        const answer = await callTool(token, 'update_water_entry', {
          timeZone: TIME_ZONE,
          id,
          amount,
        })
        const saved = await savedWater()
        if (answer)
          return saved.length === 1 && saved[0]?.amount === amount
            ? undefined
            : `The app was told ${amount}, and the log has ${listed(saved)}`
      }
      return undefined
    },
  },
  {
    name: 'delete_water_entry and its retries',
    rule: 'when it answers, the entry is not in the log',
    run: async (_, presses) => {
      const token = await connectApp()
      const { id } = await createWaterEntry(owner.id, { amount: 8 })
      for (let press = 1; press <= presses; press++) {
        if (await callTool(token, 'delete_water_entry', { id }))
          return (await savedWater()).length
            ? 'The app was told it is deleted, and the log keeps it'
            : undefined
      }
      return undefined
    },
  },
  {
    name: 'Disconnect and its retries',
    rule: 'when Settings says it is done, the app can log nothing more',
    run: async (_, presses) => {
      const token = await connectApp()
      for (let press = 1; press <= presses; press++) {
        if (!(await succeeds(disconnectApp(APP)))) continue
        await callTool(token, 'log_water', {
          timeZone: TIME_ZONE,
          amount: 8,
          requestId: crypto.randomUUID(),
        })
        return (await savedWater()).length
          ? 'The app logged water after it was disconnected'
          : undefined
      }
      return undefined
    },
  },
  {
    name: 'save_food_change and its retries',
    rule: 'when it answers, the day has the meal of the preview once',
    run: async (_, presses) => {
      setClock(NOON)
      const token = await connectApp()
      const preview = await callTool(token, 'preview_food_change', {
        timeZone: TIME_ZONE,
        newMeals: [{ ingredients: [EGG] }],
      })
      if (!preview) return undefined
      if ((await findMeals(owner.id, {})).length) return 'The preview saved the meal'
      for (let press = 1; press <= presses; press++) {
        const answer = await callTool(token, 'save_food_change', withTimeZone(preview))
        const meals = await findMeals(owner.id, {})
        if (meals.length > 1) return `One preview was saved ${meals.length} times`
        if (answer)
          return meals[0]?.ingredients[0]?.name === 'Egg'
            ? undefined
            : 'The app was told it is saved, and the day is empty'
      }
      return undefined
    },
  },
  {
    name: 'save_food_deletion and its retries',
    rule: 'when it answers, the meal is not in the day',
    run: async (_, presses) => {
      const id = await logEgg()
      const token = await connectApp()
      const preview = await callTool(token, 'preview_food_change', {
        timeZone: TIME_ZONE,
        deletedMeals: [id],
      })
      if (!preview) return undefined
      for (let press = 1; press <= presses; press++) {
        if (await callTool(token, 'save_food_deletion', withTimeZone(preview)))
          return (await findMeals(owner.id, {})).length
            ? 'The app was told it is deleted, and the day keeps it'
            : undefined
      }
      return undefined
    },
  },
  {
    name: 'save_recipe, delete_recipe and their retries',
    rule: 'a saved recipe is in the list once, and a deleted one is gone',
    run: async (_, presses) => {
      const mealId = await logEgg()
      const token = await connectApp()
      let press = 1
      while (press <= presses && !(await callTool(token, 'save_recipe', { mealId, name: 'Egg' })))
        press++
      if (press > presses) return undefined
      const [recipe, ...others] = await findRecipes(owner.id)
      if (!recipe || others.length) return `The recipe was saved ${others.length + 1} times`
      for (let again = 1; again < presses; again++)
        if (await callTool(token, 'delete_recipe', { id: recipe.id }))
          return (await findRecipes(owner.id)).length
            ? 'The app was told it is deleted, and the list keeps it'
            : undefined
      return undefined
    },
  },
  {
    name: 'set_daily_goal and its retries',
    rule: 'when it answers, the day has the goal it was told',
    run: async (choose, presses) => {
      const db = await database()
      await db.insert(goalMeasure).values({ name: 'calories' })
      await db.insert(goalType).values({ name: 'at_most' })
      const token = await connectApp()
      for (let press = 1; press <= presses; press++) {
        const amount = choose('amount', [1800, 2000])
        const goal = { startDate: TODAY, measure: 'calories', type: 'at_most', amount }
        if (await callTool(token, 'set_daily_goal', goal)) {
          const saved = await goalsOn(owner.id, TODAY)
          return saved.length === 1 && saved[0]?.amount === amount
            ? undefined
            : `The app was told ${amount}, and the day has ${saved[0]?.amount}`
        }
      }
      return undefined
    },
  },
  {
    name: 'log_weigh_in and its retries',
    rule: 'when it answers, the log has the weight it was told once',
    run: async (choose, presses) => {
      setClock(NOON)
      const token = await connectApp()
      for (let press = 1; press <= presses; press++) {
        const weight = choose('weight', [180, 179.9])
        if (!(await callTool(token, 'log_weigh_in', { date: TODAY, weight }))) continue
        const { weighIns } = await findWeight(owner.id)
        return weighIns.length === 1 && weighIns[0]?.weight === weight
          ? undefined
          : `The app was told ${weight}, and the log has ${weighIns.map((one) => one.weight).join(', ')}`
      }
      return undefined
    },
  },
  {
    name: 'set_weight_goal and its retries',
    rule: 'when it answers, the goal is the one it was told',
    run: async (choose, presses) => {
      const token = await connectApp()
      for (let press = 1; press <= presses; press++) {
        const goalWeight = choose('goal', [170, 169.5])
        if (!(await callTool(token, 'set_weight_goal', { goalWeight }))) continue
        const saved = (await findWeight(owner.id)).goalWeight
        return saved === goalWeight
          ? undefined
          : `The app was told ${goalWeight}, and the goal is ${saved}`
      }
      return undefined
    },
  },
  {
    name: 'Areas in Settings and their retries',
    rule: 'when Settings says an area is off, the app can log nothing there',
    run: async (_, presses) => {
      const token = await connectApp()
      for (let press = 1; press <= presses; press++) {
        if (!(await succeeds(allowAreas(APP, ['food', 'goals'])))) continue
        await callTool(token, 'log_water', {
          timeZone: TIME_ZONE,
          amount: 8,
          requestId: crypto.randomUUID(),
        })
        return (await savedWater()).length
          ? 'The app logged water after the area was turned off'
          : undefined
      }
      return undefined
    },
  },
]
