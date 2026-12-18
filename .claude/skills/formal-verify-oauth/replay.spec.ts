import { readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vite-plus/test'
import { replayPlan, type Step } from '../../formal-verification/graph.ts'
import { claude } from '../../../apps/api/test/oauth-clients.js'
import { grantFixture, issued } from '../../../apps/api/test/oauth-grant.js'
import { MCP_OPERATIONS, type McpOperation } from '../../../packages/shared/src/mcp.js'

type Service = Awaited<ReturnType<Awaited<ReturnType<typeof grantFixture>>['open']>>
const toolSets: McpOperation[][] = [[], ['get_meals', 'log_water'], ['get_meals']]
const scopesOf = (set: number) => (toolSets[set] ?? []).map((tool) => 'mcp:' + tool)
const changesTo = (set: number) =>
  Object.fromEntries(MCP_OPERATIONS.map((tool) => [tool, toolSets[set]?.includes(tool) ?? false]))
const deliveredScope = (set: number) => [...scopesOf(set), 'offline_access'].join(' ')
type Pair = { access_token: string; refresh_token?: string | undefined }
const tokensOf = ({ access_token, refresh_token }: Pair) => ({ access_token, refresh_token })

const reject = async (response: Response) => {
  expect(response.status).toBe(400)
  const result = (await response.json()) as { error?: unknown }
  expect(result.error).toBe('invalid_grant')
}

const same = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value) => b.includes(value))

const latch = () => {
  let signal: () => void
  const promise = new Promise<void>((resolve) => {
    signal = resolve
  })
  return { promise, resolve: () => signal() }
}

const inFlight = async (service: Service, start: () => Promise<Response>, after: number) => {
  const ready = latch()
  const gate = latch()
  const read = service.reader.introspect.bind(service.reader)
  let count = 0
  const spy = vi.spyOn(service.reader, 'introspect').mockImplementation(async (token) => {
    const result = await read(token)
    if (++count === after) {
      ready.resolve()
      await gate.promise
    }
    return result
  })
  const response = start()
  try {
    await Promise.race([
      ready.promise,
      response.then(() => {
        throw new Error('No final delivery check')
      }),
    ])
  } finally {
    spy.mockRestore()
  }
  return async () => {
    gate.resolve()
    return response
  }
}

const replay = async (path: Step[]) => {
  const dir = await mkdtemp(join(tmpdir(), 'oct-replay-'))
  const services: Service[] = []
  let release: (() => Promise<Response>) | undefined
  let sequence = 0
  let code = new URLSearchParams()
  const grants: string[] = ['']
  const refreshes = new Map<number, string>()
  let delayed = 0
  let rotating = false
  let rotation: Pair | undefined
  let retry: Pair | undefined
  const sameRotation = () => {
    if (rotation && retry) expect(tokensOf(retry)).toEqual(tokensOf(rotation))
  }
  const received = async (response: Response, id: number) => {
    const pair = await issued(response)
    if (!pair.refresh_token) throw new Error('Missing rotating token')
    if (!refreshes.has(id)) refreshes.set(id, pair.refresh_token)
    return pair
  }
  const refresh = (id: number) => {
    const value = refreshes.get(id)
    if (!value) throw new Error('Missing original token')
    return value
  }
  const actions: string[] = []
  try {
    const fixture = await grantFixture('file:' + join(dir, 'trace.db'), 'granular')
    const open = async () => {
      const service = await fixture.open()
      services.push(service)
      return service
    }
    let service = await open()
    let active = 0
    for (const { action, state } of path) {
      actions.push(action)
      const { tokens, access, owner } = service
      switch (action) {
        case 'Approve': {
          code = await service.approve(claude, [...scopesOf(1), 'offline_access'])
          const pending = await service.database.db.query.oauthPending.findFirst({
            where: (row, { gt }) => gt(row.expiresAt, new Date()),
          })
          if (!pending) throw new Error('No pending approval')
          grants.push(pending.grantId)
          sequence++
          break
        }
        case 'ExpireCode':
          await service.expireCode()
          break
        case 'Exchange':
          if (release) await received(await tokens.exchange(code), sequence)
          else {
            release = await inFlight(service, () => tokens.exchange(code), 2)
            delayed = sequence
          }
          break
        case 'RepeatCode':
        case 'RejectCode':
          await reject(await tokens.exchange(code))
          break
        case 'Rotate':
          release = await inFlight(service, () => service.renew(claude, refresh(active)), 1)
          delayed = active
          rotating = true
          rotation = undefined
          retry = undefined
          break
        case 'ExpireGrace':
          await service.endGrace()
          break
        case 'RepeatRefresh': {
          const response = await service.renew(claude, refresh(active))
          if (state['active'] === 0) await reject(response)
          else {
            const pair = await issued(response)
            expect(pair.scope).toBe(deliveredScope(state['tools'] as number))
            retry = pair
            sameRotation()
          }
          break
        }
        case 'Change':
          await access.change(owner, grants[active] ?? '', changesTo(state['tools'] as number))
          break
        case 'Disconnect':
          await access.disconnect(owner, grants[active] ?? '')
          break
        case 'Deliver': {
          if (!release) throw new Error('No token pair awaiting delivery')
          const response = await release()
          release = undefined
          if (delayed === active) {
            const pair = await received(response, delayed)
            const actor = await access.resolve(pair.access_token)
            expect(actor?.permissions).toEqual(scopesOf(state['tools'] as number))
            expect(pair.scope).toBe(deliveredScope(state['tools'] as number))
            if (rotating) {
              rotation = pair
              sameRotation()
            }
          } else await reject(response)
          delayed = 0
          rotating = false
          break
        }
        case 'Restart':
          if (!release) {
            await service.app.close()
            services.pop()
          }
          service = await open()
          break
        default:
          throw new Error('Unexpected action ' + action)
      }
      const stored = await service.database.db.query.oauthConnections.findFirst()
      active = stored?.sub ? grants.indexOf(stored.grantId) : 0
      const granted = stored?.scopes.split(' ').filter((scope) => scope !== 'offline_access')
      const { query } = service.database.db
      const sub = stored?.sub ?? ''
      const issuedScopes = [
        ...(await query.issuerOauthAccessToken.findMany({
          where: (row, { eq }) => eq(row.userId, sub),
        })),
        ...(await query.issuerOauthRefreshToken.findMany({
          where: (row, { eq }) => eq(row.userId, sub),
        })),
      ]
      const asApproved = issuedScopes.every(({ scopes }) =>
        same(JSON.parse(scopes) as string[], [...scopesOf(1), 'offline_access']),
      )
      expect({
        active,
        revision: stored?.revision ?? 0,
        proposed: sequence,
        reply: delayed,
        tools: granted
          ? toolSets.findIndex((_, set) => set > 0 && same(scopesOf(set), granted))
          : 1,
        scope: active ? (issuedScopes.length > 0 && asApproved ? 1 : 0) : state['scope'],
      }).toEqual({
        active: state['active'],
        revision: state['revision'],
        proposed: state['proposed'],
        reply: state['reply'],
        tools: state['tools'],
        scope: state['scope'],
      })
    }
  } catch (error) {
    throw new Error('OAuth replay failed after ' + actions.join(', '), { cause: error })
  } finally {
    if (release) await release()
    for (const { app } of services) await app.close()
    await rm(dir, { recursive: true, force: true })
  }
}

it('replays every transition on SQLite, the private issuer and a delayed reply', async () => {
  const graph = process.env['STATE_GRAPH']
  if (!graph) throw new Error('Missing TLC state graph')
  const plan = replayPlan(readFileSync(graph, 'utf8'))
  expect(plan.steps).toBeGreaterThan(0)
  const pending = plan.paths.filter(
    (path) => path.at(-1)?.action === 'Restart' && Number(path.at(-1)?.state['reply']) > 0,
  )
  const deliveries = plan.paths.filter(
    (path) => path.at(-2)?.action === 'Restart' && path.at(-1)?.action === 'Deliver',
  )
  expect(deliveries.length).toBeGreaterThan(0)
  expect(deliveries).toHaveLength(pending.length)
  for (const live of [true, false])
    expect(
      deliveries.some((path) => {
        const grant = path.at(-2)?.state
        return (grant?.['active'] === grant?.['reply']) === live
      }),
    ).toBe(true)
  for (const [action, count] of [
    ['Disconnect', 16],
    ['Change', 16],
    ['Exchange', 12],
  ] as const) {
    const interrupted = plan.paths.filter(
      (path) =>
        path.at(-3)?.action === 'Restart' &&
        path.at(-2)?.action === action &&
        path.at(-1)?.action === 'Deliver',
    )
    expect(interrupted.length, action + ' between restart and delivery').toBeGreaterThanOrEqual(
      count,
    )
  }
  for (const path of plan.paths) await replay(path)
  process.stdout.write(
    'Replayed ' +
      plan.steps +
      ' steps of OAuth exchange and revocation on SQLite with the private issuer\n',
  )
})
