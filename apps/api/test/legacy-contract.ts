import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import { onTestFinished } from 'vite-plus/test'
import { z } from 'zod'
import { oauthHttpFixture } from './oauth-client-flow.js'
import { claude } from './oauth-clients.js'

const food = { name: 'Toast', quantity: 1, calories: 70, servingSize: 'slice' }
const loggedAt = '2026-10-26T13:00:00Z'
const day = { date: '2026-10-26', timeZone: 'America/New_York' }

const json = z.record(z.string(), z.unknown())
const callResult = z.object({
  isError: z.boolean().optional(),
  content: z.array(json),
  structuredContent: json.optional(),
  _meta: json.optional(),
})
const toolList = z.object({
  tools: z.array(
    z.looseObject({ inputSchema: z.looseObject({ required: z.array(z.string()).optional() }) }),
  ),
})
const dailyLog = z.object({ entries: z.array(z.object({ id: z.number() })) })

const observed = (result: z.output<typeof callResult>) =>
  result.isError
    ? { isError: true, content: result.content, ...(result._meta && { _meta: result._meta }) }
    : { isError: false, fields: Object.keys(result.structuredContent ?? {}).sort() }

const legacyClient = async (mode: 'read' | 'append', scopes: string[]) => {
  const dir = await mkdtemp(join(tmpdir(), 'oct-legacy-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  const fixture = await oauthHttpFixture('file:' + join(dir, 'diary.db'), mode)
  const { app, connect } = await fixture.openHttp()
  onTestFinished(() => app.close())
  const http = request(app.getHttpServer())
  const login = await http.post('/v1/login').send(fixture.credentials).expect(200)
  const owner = 'Bearer ' + z.object({ accessToken: z.string() }).parse(login.body).accessToken
  const token = await connect(claude, fixture.credentials, [...scopes, 'offline_access'])
  const rpc = async (method: string, params: object) => {
    const response = await http
      .post('/mcp')
      .set('Authorization', 'Bearer ' + token.access_token)
      .set('Accept', 'application/json, text/event-stream')
      .set('MCP-Protocol-Version', '2025-06-18')
      .send({ jsonrpc: '2.0', id: randomUUID(), method, params })
      .expect(200)
    return z.object({ result: z.unknown() }).parse(response.body).result
  }
  const call = async (name: string, args: object) =>
    observed(callResult.parse(await rpc('tools/call', { name, arguments: args })))
  const removeAll = async () => {
    const log = await http.get('/v1/daily-log').query(day).set('Authorization', owner).expect(200)
    for (const entry of dailyLog.parse(log.body).entries)
      await http
        .delete('/v1/food-entries/' + entry.id)
        .set('Authorization', owner)
        .expect(204)
  }
  const toolsWithUnorderedRequired = async () => {
    const listed = toolList.parse(await rpc('tools/list', {}))
    for (const { inputSchema } of listed.tools) inputSchema.required?.sort()
    return listed
  }
  return { tools: toolsWithUnorderedRequired, call, removeAll }
}

export const observeLegacyContract = async () => {
  const append = await legacyClient('append', ['meals:read', 'meals:append'])
  const args = { ...food, loggedAt, requestId: randomUUID() }
  const saved = {
    tools: await append.tools(),
    logFood: await append.call('log_food', args),
    retry: await append.call('log_food', args),
    getMeals: await append.call('get_meals', day),
  }
  await append.removeAll()
  const appendClient = {
    ...saved,
    deletedRetry: await append.call('log_food', args),
    invalidQuantity: await append.call('log_food', {
      ...args,
      requestId: randomUUID(),
      quantity: 0,
    }),
    missingRequestId: await append.call('log_food', { ...food, loggedAt }),
    invalidDay: await append.call('get_meals', { date: 'yesterday' }),
    missingEntry: await append.call('get_food_entry', { id: 999999 }),
    invalidEntryId: await append.call('get_food_entry', { id: -1 }),
    granularTool: await append.call('get_daily_log', day),
    unknownTool: await append.call('no_such_tool', {}),
  }

  const read = await legacyClient('append', ['meals:read'])
  const readClient = {
    tools: await read.tools(),
    logFood: await read.call('log_food', { ...args, requestId: randomUUID() }),
    unknownTool: await read.call('no_such_tool', {}),
  }

  const readMode = await legacyClient('read', ['meals:read'])
  const readModeClient = {
    tools: await readMode.tools(),
    logFood: await readMode.call('log_food', { ...args, requestId: randomUUID() }),
  }

  return { appendClient, readClient, readModeClient }
}
