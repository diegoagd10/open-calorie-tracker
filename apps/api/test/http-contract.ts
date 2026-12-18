import { METHODS, type Server } from 'node:http'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { totalOf } from '@open-calorie-tracker/shared'
import type { Request } from 'express'
import type request from 'supertest'
import { expect } from 'vite-plus/test'

type Route = { path: string; methods: Record<string, boolean> }
type Read = [request.Test, object]

const effects = new Map([
  ['POST /v1/login', 'GET /v1/session'],
  ['POST /v1/register', 'GET /v1/session'],
  ['POST /v1/logout', 'GET /v1/session'],
  ['POST /v1/token', 'GET /v1/settings/api-keys'],
  ['PATCH /v1/settings/daily-goals', 'GET /v1/settings/daily-goals'],
  ['PUT /v1/settings/weight-goal', 'GET /v1/settings/weight-goal'],
  ['PUT /v1/settings/password', 'POST /v1/login'],
  ['POST /v1/settings/api-keys', 'GET /v1/settings/api-keys'],
  ['DELETE /v1/settings/api-keys/:id', 'GET /v1/settings/api-keys'],
  ['POST /v1/serving-sizes', 'GET /v1/serving-sizes'],
  ['POST /v1/weight-entries', 'GET /v1/weight-history'],
  ['PATCH /v1/settings/connections/:id', 'GET /v1/settings/connections/tools'],
  ['DELETE /v1/settings/connections/:id', 'GET /v1/settings/connections'],
])
for (const path of ['/v1/water-entries', '/v1/food-entries']) {
  effects.set('POST ' + path, 'GET ' + path + '/:id')
  effects.set('PATCH ' + path + '/:id', 'GET ' + path + '/:id')
  effects.set('DELETE ' + path + '/:id', 'GET /v1/daily-log')
}

const endpoint = (route: Route, method: string) =>
  (route.methods['_all'] || METHODS.every((verb) => route.methods[verb.toLowerCase()])
    ? 'ALL'
    : method.toUpperCase()) +
  ' ' +
  route.path

export function httpContract(app: NestExpressApplication, covered = new Set<string>()) {
  const server: Server = app.getHttpServer()
  const { router } = app.getHttpAdapter().getInstance() as unknown as {
    router: { stack: { route?: Route }[] }
  }
  const endpoints = router.stack.flatMap(({ route }) =>
    route ? [...new Set(Object.keys(route.methods).map((method) => endpoint(route, method)))] : [],
  )
  expect(endpoints.length).toBeGreaterThan(0)
  expect(new Set(endpoints).size, 'duplicate routes').toBe(endpoints.length)

  type Saved = { loggedAt: string; auth: string; response: object; persisted: object }
  const entries = new Map<string, Saved>()
  const requests = new Map<string, string>()
  async function exchange(test: request.Test, status: number, expected: object | null) {
    let incoming: (Request & { auth?: { actor: { userId: number } } }) | undefined
    const capture = (req: Request) => {
      incoming = req
    }
    server.prependOnceListener('request', capture)
    try {
      const response = await test.expect(status)
      if (!incoming?.route) throw new Error('No matched HTTP route')
      const route = endpoint(incoming.route as Route, incoming.method)
      expect(endpoints).toContain(route)
      if (route === 'ALL /v1/mcp') expect(status).toBe(405)
      else expect(status, 'expected a successful response for ' + route).toBeGreaterThanOrEqual(200)
      if (route !== 'ALL /v1/mcp') expect(status).toBeLessThan(300)
      if (expected === null) {
        expect(status).toBe(204)
        expect(response.text).toBe('')
      } else {
        if (!Array.isArray(expected))
          expect(Object.keys(expected).length, 'empty contract for ' + route).toBeGreaterThan(0)
        expect(response.body, route).toMatchObject(expected)
      }
      return {
        route,
        body: response.body as Record<string, unknown>,
        id: incoming.params['id'],
        auth: incoming.headers.authorization,
        owner: incoming.auth?.actor.userId,
        query: incoming.query,
        input: incoming.body as Record<string, unknown>,
      }
    } finally {
      server.removeListener('request', capture)
    }
  }

  async function check(
    test: request.Test,
    status: number,
    expected: object | null,
    readBack?: (body: Record<string, unknown>) => Read,
  ) {
    const { route, body, id, input, auth, owner } = await exchange(test, status, expected)
    if (!route.startsWith('GET ') && route !== 'ALL /v1/mcp' && route !== 'POST /v1/mcp') {
      if (!readBack) throw new Error('Missing HTTP readback for ' + route)
      const [read, value] = readBack(body)
      const next = await exchange(read, 200, value)
      expect(next.route, 'wrong readback for ' + route).toBe(effects.get(route))
      if (auth && next.route.startsWith('GET '))
        expect(next.auth === auth, 'read with the same session').toBe(true)
      if (route === 'POST /v1/logout')
        expect(Boolean(auth) && next.auth === auth, 'verify the revoked session').toBe(true)
      if (route === 'POST /v1/login' || route === 'POST /v1/register')
        expect(
          next.auth === 'Bearer ' + String(body['accessToken']),
          'read using the newly issued session',
        ).toBe(true)
      if (route === 'POST /v1/weight-entries') {
        const entry = { date: input['date'], weight: input['weight'] }
        const expectedEntries = (value as { entries?: unknown }).entries
        expect(Array.isArray(expectedEntries), 'assert date and weight').toBe(true)
        expect(expectedEntries, 'assert date and weight').toContainEqual(entry)
        expect(next.body['entries']).toContainEqual(expect.objectContaining(entry))
      }
      if (route === 'PUT /v1/settings/weight-goal')
        expect(next.body).toMatchObject({
          startWeight: input['startWeight'],
          goalWeight: input['goalWeight'],
          startDate: input['date'],
        })
      if (next.route === 'GET /v1/daily-log') {
        const key = route.split(' ')[1]?.replace(':id', String(id)) ?? ''
        const previous = entries.get(key)
        if (!previous || previous.auth !== auth)
          throw new Error('Verify the entry before deleting it')
        const timeZone = next.query['timeZone']
        if (typeof timeZone !== 'string') throw new Error('Supply the log time zone')
        const date = Temporal.Instant.from(previous.loggedAt)
          .toZonedDateTimeISO(timeZone)
          .toPlainDate()
          .toString()
        expect(next.query['date'], 'read the affected day').toBe(date)
        expect(next.body['entries']).not.toContainEqual(
          expect.objectContaining({
            id: Number(id),
            type: key.includes('/water-') ? 'water' : 'food',
          }),
        )
        entries.delete(key)
      }
      if (next.route.endsWith('/:id')) {
        expect(next.body['id']).toBe(Number(next.id))
        expect(next.id, 'read back the written entry').toBe(String(id ?? body['id']))
        expect(body['id']).toBe(Number(next.id))
        const key = next.route.slice(4).replace(':id', String(next.id))
        const returned = body['loggedAt']
        const persisted = next.body['loggedAt']
        expect(returned, 'response loggedAt').toBeTypeOf('string')
        expect(persisted, 'persisted loggedAt').toBeTypeOf('string')
        if (!auth || owner === undefined) throw new Error('Missing authenticated entry owner')
        const create = route.startsWith('POST ')
        const requestId = input['requestId']
        const intent =
          create && typeof requestId === 'string'
            ? JSON.stringify([owner, route, requestId])
            : undefined
        const priorKey = intent && requests.get(intent)
        if (priorKey) expect(key, 'retry must return the saved entry').toBe(priorKey)
        const previous = entries.get(key)
        if (create && !priorKey)
          expect(previous, 'new intent must create a new entry').toBeUndefined()
        else expect(previous, 'verify loggedAt before editing or retrying').toBeDefined()
        const instant = (value: unknown) => Temporal.Instant.from(String(value)).epochMilliseconds
        const expectedTime = instant(previous?.loggedAt ?? input['loggedAt'] ?? returned)
        expect(instant(returned), 'response loggedAt').toBe(expectedTime)
        expect(instant(persisted), 'persisted loggedAt').toBe(expectedTime)
        const saved = {
          loggedAt: String(persisted),
          auth,
          response: { ...body, loggedAt: expectedTime },
          persisted: { ...next.body, loggedAt: expectedTime },
        }
        if (priorKey) {
          expect(saved.response, 'retry must return the saved response').toEqual(previous?.response)
          expect(saved.persisted, 'retry must preserve the saved entry').toEqual(
            previous?.persisted,
          )
        } else {
          expect(next.body).toMatchObject(
            Object.fromEntries(
              Object.entries(input).filter(([key]) => !['requestId', 'loggedAt'].includes(key)),
            ),
          )
        }
        if (body['type'] === 'water') expect(body['amount']).toBe(next.body['amount'])
        else {
          expect(body).toMatchObject({
            type: 'food',
            name: next.body['name'],
            quantity: next.body['quantity'],
            servingSize: next.body['servingSize'],
          })
          const label = body['perServing'] as Record<string, number | null>
          expect(next.body).toMatchObject(label)
          for (const [key, value] of Object.entries(label))
            expect(body[key], key).toBe(totalOf(value, Number(next.body['quantity'])))
        }
        entries.set(key, saved)
        if (intent) requests.set(intent, key)
      }
      if (route === 'PATCH /v1/settings/daily-goals') expect(next.body).toMatchObject(input)
      if (route === 'PATCH /v1/settings/connections/:id')
        expect(next.body['connections']).toContainEqual(
          expect.objectContaining({ grantId: id, tools: body['tools'] }),
        )
      if (next.route.startsWith('GET ')) covered.add(next.route)
    }
    covered.add(route)
    return body
  }
  const missing = () => endpoints.filter((route) => !covered.has(route))
  return {
    check,
    missing,
    complete: () => {
      expect(missing(), 'Missing HTTP contracts').toEqual([])
    },
  }
}
