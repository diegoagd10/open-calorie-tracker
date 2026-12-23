import { generateKeyPairSync, sign } from 'node:crypto'
import { WaterEntry } from '../app/(daily-log)/_lib/api/models/index.ts'
import { createWaterEntry, findWaterEntries } from '../app/(daily-log)/_lib/water-entries.ts'
import { disconnectApp } from '../app/(settings)/_lib/connected-apps-actions.ts'
import { database } from '../app/_shared/_lib/database.ts'
import { jwks, oauthClient, oauthConsent } from '../app/_shared/_lib/schema.ts'
import { succeeds } from './network.ts'
import type { Scenario } from './scenario.model.ts'
import { owner } from './stand-ins.ts'
import { ToolAnswer } from './tool-answer.model.ts'
import type { ToolInput } from './tool-input.model.ts'

process.env.BETTER_AUTH_URL = 'http://localhost'

const APP = 'https://claude.ai/oauth/mcp-oauth-client-metadata'
const SCOPES = ['water:read', 'water:write']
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
  input: ToolInput,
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
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name, arguments: input },
      }),
    }).then(async (response) => {
      if (response.status === 401) return
      const text = await response.text()
      const message = /^data: (.*)$/m.exec(text)?.[1] ?? text
      const { result } = ToolAnswer.parse(JSON.parse(message))
      if (!result.isError) done = result.content[0]?.text
    }),
  )
  return done
}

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
        const answer = await callTool(token, 'log_water', { amount: 8, requestId })
        const saved = await savedWater()
        if (saved.length > 1) return `One drink was logged ${saved.length} times`
        if (answer) {
          const { id, amount } = WaterEntry.parse(JSON.parse(answer))
          return saved[0]?.id === id && saved[0].amount === amount
            ? undefined
            : `The app was told ${amount}, and the log has ${listed(saved)}`
        }
        const [entry] = saved
        if (!entry || changed) continue
        changed = true
        const change = choose('the app also', ['waits', 'changes the entry', 'deletes the entry'])
        if (change === 'changes the entry')
          await callTool(token, 'update_water_entry', { id: entry.id, amount: 12 })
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
        const answer = await callTool(token, 'update_water_entry', { id, amount })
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
        await callTool(token, 'log_water', { amount: 8, requestId: crypto.randomUUID() })
        return (await savedWater()).length
          ? 'The app logged water after it was disconnected'
          : undefined
      }
      return undefined
    },
  },
]
