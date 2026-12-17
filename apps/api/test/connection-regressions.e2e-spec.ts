import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MCP_OPERATIONS, MCP_SCOPES, type McpOperation } from '@open-calorie-tracker/shared'
import request from 'supertest'
import { expect, it, onTestFinished, vi } from 'vite-plus/test'
import { z } from 'zod'
import { operationsFor } from '../src/auth/policy/delegated.js'
import type { IssuerConfig } from '../src/config/oauth.js'
import { accessTokenFor, withBearer } from './app.js'
import { claude } from './oauth-clients.js'
import { grantFixture, issued } from './oauth-grant.js'

const url = '/v1/settings/connections'
type Changes = Partial<Record<McpOperation, boolean>>
type Fixture = Awaited<ReturnType<typeof grantFixture>>

const deployedWeb = z.strictObject({
  enabled: z.boolean(),
  connections: z.array(
    z.strictObject({
      grantId: z.uuidv4(),
      client: z.enum(['Claude', 'ChatGPT', 'Grok Bot', 'Grok Bot / Cursor']),
      scopes: z.array(z.enum(['meals:read', 'meals:append', 'offline_access', ...MCP_SCOPES])),
      approvedAt: z.iso.datetime(),
      expiresAt: z.iso.datetime().nullable(),
    }),
  ),
})

const temporary = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'oct-regressions-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  return 'file:' + join(dir, 'regressions.db')
}

const open = async (fixture: Fixture) => {
  const service = await fixture.open()
  onTestFinished(async () => {
    vi.restoreAllMocks()
    await service.app.close()
  })
  const http = request(service.app.getHttpServer())
  const { username, password } = fixture.credentials
  const owner = await accessTokenFor(service.app, username, password)
  const list = async () => (await withBearer(http.get(url), owner).expect(200)).body as unknown
  const grantId = async () => {
    const [connection] = (await service.access.list(service.owner)).connections
    if (!connection) throw new Error('Expected a connection')
    return connection.grantId
  }
  const edit = async (changes: Changes) =>
    service.access.change(service.owner, await grantId(), changes)
  const tools = async (token: string) => {
    const actor = await service.access.resolve(token)
    return actor && operationsFor(actor).toSorted()
  }
  const refresh = (pair: { refresh_token?: string | undefined }) => {
    if (!pair.refresh_token) throw new Error('Expected a refresh token')
    return pair.refresh_token
  }
  const connected = async () =>
    ((await list()) as { connections: unknown[] }).connections.length === 1
  const shown = async () => {
    const response = await withBearer(http.get(url + '/tools'), owner).expect(200)
    return (
      response.body as { connections: { tools: McpOperation[] }[] }
    ).connections[0]?.tools.toSorted()
  }
  const patch = async (changes: Changes) =>
    (await withBearer(http.patch(`${url}/${await grantId()}`), owner).send({ changes })).status
  const helpers = { http, owner, list, grantId, edit, tools, refresh, connected, shown, patch }
  return { ...service, ...helpers }
}

const start = async (scopes: string[], mode: IssuerConfig['mode'] = 'granular') => {
  const service = await open(await grantFixture(await temporary(), mode))
  const first = await issued(await service.exchange(await service.approve(claude, scopes)))
  return { ...service, first }
}

const latch = () => {
  let release = () => {}
  const opened = new Promise<void>((resolve) => {
    release = resolve
  })
  return { opened, release }
}

it.each<[IssuerConfig['mode'], string[], string, string, string[]]>([
  [
    'granular',
    ['mcp:get_meals', 'mcp:log_water', 'offline_access'],
    'mcp:get_meals offline_access',
    'mcp:get_meals mcp:log_water offline_access',
    ['get_meals', 'log_water'],
  ],
  [
    'append',
    ['meals:read', 'meals:append', 'offline_access'],
    'meals:read offline_access',
    'meals:read offline_access',
    ['get_food_entry', 'get_meals'],
  ],
])(
  '#1 a refresh that asks for fewer tools keeps what Settings grants in granular mode and stays narrowed otherwise (%s)',
  async (mode, scopes, narrow, announced, kept) => {
    const { first, renew, refresh, tools } = await start(scopes, mode)
    const narrowed = await issued(await renew(claude, refresh(first), narrow))
    const next = await issued(await renew(claude, refresh(narrowed)))
    expect(next.scope).toBe(announced)
    expect(await tools(next.access_token)).toEqual(kept)
    expect(await tools(narrowed.access_token)).toEqual(kept)
  },
)

it('#2 a change from a stale tab does not restore a tool revoked elsewhere', async () => {
  const { first, grantId, http, owner, tools } = await start([
    'mcp:get_meals',
    'mcp:delete_water_entry',
    'offline_access',
  ])
  const id = await grantId()
  const patch = (changes: Changes) =>
    withBearer(http.patch(`${url}/${id}`), owner).send({ changes })
  await patch({ delete_water_entry: false }).expect(200, { tools: ['get_meals'] })
  await patch({ log_water: true }).expect(200, { tools: ['get_meals', 'log_water'] })
  expect(await tools(first.access_token)).toEqual(['get_meals', 'log_water'])
})

it('#3 a retry inside the grace window after a change during rotation returns the same pair', async () => {
  const service = await start(['mcp:get_meals', 'mcp:log_water', 'offline_access'])
  const { first, renew, refresh, edit, tools, issuer } = service
  const { adapter } = await issuer.$context
  const find = adapter.findOne.bind(adapter)
  let edited = false
  vi.spyOn(adapter, 'findOne').mockImplementation(async (args) => {
    const row = await find(args)
    if (!edited && args.model === 'oauthRefreshToken') {
      edited = true
      await edit({ log_water: false })
    }
    return row
  })
  const rotated = await issued(await renew(claude, refresh(first)))
  expect(edited).toBe(true)
  const retried = await renew(claude, refresh(first))
  expect(retried.status).toBe(200)
  const body = (await retried.json()) as { access_token: string; refresh_token: string }
  expect([body.access_token, body.refresh_token]).toEqual([
    rotated.access_token,
    rotated.refresh_token,
  ])
  expect(await tools(rotated.access_token)).toEqual(['get_meals'])
})

it('#4 a refresh that asks only for offline access gets the granted tools and keeps the app connected', async () => {
  const { first, renew, refresh, tools, connected } = await start([
    'mcp:get_meals',
    'offline_access',
  ])
  const renewed = await issued(await renew(claude, refresh(first), 'offline_access'))
  expect(renewed.scope).toBe('mcp:get_meals offline_access')
  expect(await tools(renewed.access_token)).toEqual(['get_meals'])
  expect(await connected()).toBe(true)
})

it('#4 a refresh whose requested tools the owner turns off meanwhile gets the remaining tools and keeps the app connected', async () => {
  const service = await start(['mcp:get_meals', 'mcp:log_water', 'offline_access'])
  const { first, renew, refresh, edit, tools, connected, reader } = service
  const narrowed = await issued(await renew(claude, refresh(first), 'mcp:log_water offline_access'))
  const introspect = reader.introspect.bind(reader)
  vi.spyOn(reader, 'introspect').mockImplementationOnce(async (token) => {
    const claims = await introspect(token)
    await edit({ log_water: false })
    return claims
  })
  const renewed = await issued(await renew(claude, refresh(narrowed)))
  expect(renewed.scope).toBe('mcp:get_meals offline_access')
  expect(await tools(renewed.access_token)).toEqual(['get_meals'])
  expect(await connected()).toBe(true)
})

it('#7 a delayed refresh reply announces only the tools the owner still allows', async () => {
  const service = await start(['mcp:get_meals', 'mcp:get_weight_history', 'offline_access'])
  const { first, renew, refresh, edit, tools, reader } = service
  const reached = latch()
  const gate = latch()
  const introspect = reader.introspect.bind(reader)
  vi.spyOn(reader, 'introspect').mockImplementationOnce(async (token) => {
    const claims = await introspect(token)
    reached.release()
    await gate.opened
    return claims
  })
  const pending = renew(claude, refresh(first))
  await reached.opened
  await edit({ get_weight_history: false })
  gate.release()
  const renewed = await issued(await pending)
  expect(renewed.scope).toBe('mcp:get_meals offline_access')
  expect(await tools(renewed.access_token)).toEqual(['get_meals'])
})

it('#8 a legacy client keeps refreshing with its original scope and gets the tools the owner turns on', async () => {
  const fixture = await grantFixture(await temporary(), 'append')
  const legacy = await open(fixture)
  const scope = 'meals:read meals:append offline_access'
  const first = await issued(await legacy.exchange(await legacy.approve(claude, scope.split(' '))))
  await legacy.app.close()
  if (!fixture.config.oauth) throw new Error('Expected OAuth')
  fixture.config.oauth.mode = 'granular'
  const { renew, refresh, edit, tools } = await open(fixture)
  await edit({ get_daily_log: true })
  const renewed = await renew(claude, refresh(first), scope)
  expect(renewed.status).toBe(200)
  const body = (await renewed.json()) as { access_token: string }
  expect(await tools(body.access_token)).toEqual([
    'get_daily_log',
    'get_food_entry',
    'get_meals',
    'log_food',
  ])
})

it('#9 the connections list still parses in the previously deployed web build', async () => {
  const { list } = await start(['mcp:get_meals', 'mcp:log_water', 'offline_access'])
  const parsed = deployedWeb.safeParse(await list())
  expect(parsed.error?.issues ?? []).toEqual([])
  expect(parsed.data?.connections).toMatchObject([
    { client: 'Claude', scopes: ['mcp:get_meals', 'mcp:log_water', 'offline_access'] },
  ])
})

const outcome = async (response: Response) =>
  response.ok ? 'issued' : ((await response.json()) as { error: string }).error

const turnOffDuringRefresh = (service: Awaited<ReturnType<typeof start>>, changes: Changes) => {
  const introspect = service.reader.introspect.bind(service.reader)
  vi.spyOn(service.reader, 'introspect').mockImplementationOnce(async (token) => {
    const claims = await introspect(token)
    await service.edit(changes)
    return claims
  })
}

it('second review #1 a retry with another scope right after a refresh during a change keeps the app connected', async () => {
  const service = await start(['mcp:get_meals', 'mcp:log_water', 'offline_access'])
  const { first, renew, refresh, connected } = service
  turnOffDuringRefresh(service, { log_water: false })
  await renew(claude, refresh(first), 'mcp:log_water offline_access')
  const retried = await renew(claude, refresh(first), 'mcp:get_meals offline_access')
  expect({ reply: await outcome(retried), connected: await connected() }).toEqual({
    reply: 'issued',
    connected: true,
  })
})

it('second review #1 restoring a tool after a refresh during its removal keeps the app connected', async () => {
  const service = await start(['mcp:get_meals', 'mcp:log_water', 'offline_access'])
  const { first, renew, refresh, edit, connected } = service
  const narrowed = await issued(await renew(claude, refresh(first), 'mcp:log_water offline_access'))
  turnOffDuringRefresh(service, { log_water: false })
  const during = await renew(claude, refresh(narrowed))
  const held = during.ok ? await issued(during) : narrowed
  onTestFinished(() => {
    vi.useRealTimers()
  })
  vi.setSystemTime(Date.now() + 31_000)
  await edit({ log_water: true })
  const next = await renew(claude, refresh(held))
  expect({ reply: await outcome(next), connected: await connected() }).toEqual({
    reply: 'issued',
    connected: true,
  })
})

it('second review #2 Settings shows the tools of a client that echoes the announced scope', async () => {
  const { first, renew, refresh, patch, shown, tools } = await start([
    'mcp:get_meals',
    'offline_access',
  ])
  const renewed = await issued(await renew(claude, refresh(first), first.scope))
  expect(await patch({ log_water: true })).toBe(200)
  expect(await patch({ get_meals: false })).toBe(200)
  expect(await shown()).toEqual(['log_water'])
  expect(await tools(renewed.access_token)).toEqual(await shown())
})

it('second review #2 Settings shows the tools of a client that narrowed its own scope', async () => {
  const { first, renew, refresh, patch, shown, tools } = await start([
    'mcp:get_meals',
    'mcp:get_weight_history',
    'offline_access',
  ])
  const narrowed = await issued(await renew(claude, refresh(first), 'mcp:get_meals offline_access'))
  expect(await patch({ get_weight_history: false })).toBe(200)
  expect(await patch({ get_weight_history: true })).toBe(200)
  expect(await tools(narrowed.access_token)).toEqual(await shown())
})

it('second review #2 an app connected before tool switches gets the tools the owner turns on', async () => {
  const fixture = await grantFixture(await temporary(), 'append')
  const legacy = await open(fixture)
  const scopes = ['meals:read', 'meals:append', 'offline_access']
  const first = await issued(await legacy.exchange(await legacy.approve(claude, scopes)))
  await legacy.app.close()
  if (!fixture.config.oauth) throw new Error('Expected OAuth')
  fixture.config.oauth.mode = 'granular'
  const { patch, shown, tools } = await open(fixture)
  expect(await patch({ log_water: true })).toBe(200)
  expect(await tools(first.access_token)).toContain('log_water')
  expect(await tools(first.access_token)).toEqual(await shown())
})

it('second review #8 a legacy client can echo the scope a refresh announced after an owner edit', async () => {
  const fixture = await grantFixture(await temporary(), 'append')
  const legacy = await open(fixture)
  const scope = 'meals:read meals:append offline_access'
  const first = await issued(await legacy.exchange(await legacy.approve(claude, scope.split(' '))))
  await legacy.app.close()
  if (!fixture.config.oauth) throw new Error('Expected OAuth')
  fixture.config.oauth.mode = 'granular'
  const { renew, refresh, edit, connected } = await open(fixture)
  await edit({ get_food_entry: false })
  const rotated = await issued(await renew(claude, refresh(first), scope))
  const echoed = await renew(claude, refresh(rotated), rotated.scope)
  expect({ reply: await outcome(echoed), connected: await connected() }).toEqual({
    reply: 'issued',
    connected: true,
  })
})

it('second review control: each tool alone reaches the same token and survives a refresh', async () => {
  const { first, renew, refresh, patch, shown, tools } = await start([
    'mcp:get_meals',
    'mcp:log_water',
    'mcp:delete_water_entry',
    'offline_access',
  ])
  let pair = first
  for (const tool of MCP_OPERATIONS) {
    const only = Object.fromEntries(MCP_OPERATIONS.map((other) => [other, other === tool]))
    expect(await patch(only)).toBe(200)
    expect(await tools(pair.access_token)).toEqual([tool])
    pair = await issued(await renew(claude, refresh(pair)))
    expect(await tools(pair.access_token)).toEqual([tool])
    expect(await shown()).toEqual([tool])
  }
})

it('second review control: simultaneous changes to different tools all survive', async () => {
  const { first, patch, tools } = await start(['mcp:get_meals', 'offline_access'])
  const replies = await Promise.all(MCP_OPERATIONS.slice(1).map((tool) => patch({ [tool]: true })))
  expect(replies).toEqual(replies.map(() => 200))
  expect(await tools(first.access_token)).toEqual(MCP_OPERATIONS.toSorted())
})
