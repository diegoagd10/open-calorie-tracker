import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ENTRY_DELETED_MESSAGE, GENERIC_ERROR_MESSAGE } from '@open-calorie-tracker/shared'
import request from 'supertest'
import { expect, it, onTestFinished, vi } from 'vite-plus/test'
import { z } from 'zod'
import { FoodEntriesService } from '../src/food-entries/food-entries.service.js'
import { mcpClients } from './mcp-clients.js'
import { oauthHttpFixture } from './oauth-client-flow.js'
import { claude } from './oauth-clients.js'

const food = { name: 'Toast', quantity: 1, calories: 70, servingSize: 'slice' }
const loggedAt = '2026-10-26T13:00:00Z'
const day = { date: '2026-10-26', timeZone: 'America/New_York' }

const callResult = z.object({
  isError: z.boolean().optional(),
  content: z.array(z.object({ type: z.string(), text: z.string() })),
})
const dailyLog = z.object({ entries: z.array(z.object({ id: z.number() })) })

const legacyClient = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'oct-contract-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  const fixture = await oauthHttpFixture('file:' + join(dir, 'diary.db'), 'append')
  const { app, connect } = await fixture.openHttp()
  onTestFinished(() => app.close())
  const http = request(app.getHttpServer())
  const login = await http.post('/v1/login').send(fixture.credentials).expect(200)
  const owner = 'Bearer ' + z.object({ accessToken: z.string() }).parse(login.body).accessToken
  const token = await connect(claude, fixture.credentials, [
    'meals:read',
    'meals:append',
    'offline_access',
  ])
  const call = async (name: string, args: object) => {
    const response = await http
      .post('/mcp')
      .set('Authorization', 'Bearer ' + token.access_token)
      .set('Accept', 'application/json, text/event-stream')
      .set('MCP-Protocol-Version', '2025-06-18')
      .send({
        jsonrpc: '2.0',
        id: randomUUID(),
        method: 'tools/call',
        params: { name, arguments: args },
      })
      .expect(200)
    return z.object({ result: callResult }).parse(response.body).result
  }
  const removeAll = async () => {
    const log = await http.get('/v1/daily-log').query(day).set('Authorization', owner).expect(200)
    for (const entry of dailyLog.parse(log.body).entries)
      await http
        .delete('/v1/food-entries/' + entry.id)
        .set('Authorization', owner)
        .expect(204)
  }
  return { call, removeAll }
}

it('a legacy meals:append OAuth client keeps the previous error text', async () => {
  const { call, removeAll } = await legacyClient()
  const args = { ...food, loggedAt, requestId: randomUUID() }
  expect((await call('log_food', args)).isError).toBeFalsy()
  await removeAll()
  expect(await call('log_food', args)).toMatchObject({
    isError: true,
    content: [{ type: 'text', text: GENERIC_ERROR_MESSAGE }],
  })
  expect(await call('log_food', { ...args, requestId: randomUUID(), quantity: 0 })).toMatchObject({
    isError: true,
    content: [{ type: 'text', text: 'Invalid tool arguments' }],
  })
})

it('limited keys and granular OAuth are told the entry was deleted', async () => {
  const { apiKey, oauth, diary } = await mcpClients(['log_food', 'delete_food_entry'])
  for (const client of [apiKey, oauth]) {
    const args = { ...food, loggedAt, requestId: randomUUID() }
    const saved = await client.call('log_food', args)
    expect(saved.isError).toBeFalsy()
    const [entry] = await diary(day)
    expect(entry).toBeDefined()
    expect((await client.call('delete_food_entry', { id: entry?.id })).isError).toBeFalsy()
    expect(await client.call('log_food', args)).toMatchObject({
      isError: true,
      content: [{ text: ENTRY_DELETED_MESSAGE }],
    })
  }
})

it('no client sees the internal message of an unexpected failure', async () => {
  const { apiKey, oauth } = await mcpClients(['log_food'])
  const failure = vi
    .spyOn(FoodEntriesService.prototype, 'append')
    .mockRejectedValue(new Error('SQLITE_BUSY: database is locked'))
  onTestFinished(() => failure.mockRestore())
  for (const client of [apiKey, oauth]) {
    const body: unknown = await client.send('tools/call', {
      name: 'log_food',
      arguments: { ...food, loggedAt, requestId: randomUUID() },
    })
    expect(body).toMatchObject({
      result: { isError: true, content: [{ text: GENERIC_ERROR_MESSAGE }] },
    })
    expect(JSON.stringify(body)).not.toContain('SQLITE_BUSY')
  }
})
