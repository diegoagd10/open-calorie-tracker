import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { McpOperation } from '@open-calorie-tracker/shared'
import request from 'supertest'
import { onTestFinished } from 'vite-plus/test'
import { z } from 'zod'
import { oauthHttpFixture } from './oauth-client-flow.js'
import { claude, chatgpt } from './oauth-clients.js'

const list = z.object({
  tools: z.array(z.object({ name: z.string(), inputSchema: z.record(z.string(), z.unknown()) })),
})
const result = z.object({
  isError: z.boolean().optional(),
  structuredContent: z.record(z.string(), z.unknown()).optional(),
  content: z.array(z.object({ text: z.string() })),
})

export const mcpClients = async (
  operations: readonly McpOperation[],
  client: typeof claude | typeof chatgpt = claude,
) => {
  const dir = await mkdtemp(join(tmpdir(), 'oct-clients-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  const fixture = await oauthHttpFixture('file:' + join(dir, 'diary.db'), 'granular')
  const { app, connect, revoke } = await fixture.openHttp()
  const http = request(app.getHttpServer())
  onTestFinished(() => app.close())
  const login = await http.post('/v1/login').send(fixture.credentials).expect(200)
  const owner = 'Bearer ' + z.object({ accessToken: z.string() }).parse(login.body).accessToken
  const created = await http
    .post('/v1/settings/api-keys')
    .set('Authorization', owner)
    .send({ name: 'Test client', expiresIn: '30d', operations })
    .expect(201)
  const key = z.object({ key: z.string(), id: z.number() }).parse(created.body)
  const oauth = await connect(
    client,
    fixture.credentials,
    operations.map((name) => 'mcp:' + name),
  )
  const session = (path: string, bearer: string) => {
    const post = (method: string, params: object = {}) =>
      http
        .post(path)
        .set('Authorization', 'Bearer ' + bearer)
        .set('Accept', 'application/json, text/event-stream')
        .set('MCP-Protocol-Version', '2025-06-18')
        .send({ jsonrpc: '2.0', id: randomUUID(), method, params })
    const rpc = async (method: string, params?: object) => {
      const response = await post(method, params).expect(200)
      return z.object({ result: z.unknown() }).parse(response.body).result
    }
    return {
      list: async () => list.parse(await rpc('tools/list')).tools,
      call: async (name: McpOperation, args: object) =>
        result.parse(await rpc('tools/call', { name, arguments: args })),
      status: async () => (await post('tools/list')).status,
      send: async (method: string, params: object): Promise<unknown> =>
        z.unknown().parse((await post(method, params).expect(200)).body),
    }
  }
  return {
    apiKey: session('/v1/mcp', key.key),
    oauth: session('/mcp', oauth.access_token),
    revokeKey: async () => {
      await http
        .delete('/v1/settings/api-keys/' + key.id)
        .set('Authorization', owner)
        .expect(204)
    },
    revokeOAuth: async () => (await revoke(client, oauth.access_token)).status,
    diary: async (day: object) => {
      const response = await http
        .get('/v1/daily-log')
        .query(day)
        .set('Authorization', owner)
        .expect(200)
      return z
        .object({ entries: z.array(z.looseObject({ id: z.int(), type: z.string() })) })
        .parse(response.body).entries
    },
  }
}
