import { request as send } from 'node:http'
import { SignJWT } from 'jose'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test'
import { Database } from '../src/db/database.js'
import { seedUser } from '../src/db/seed.js'
import {
  TEST_ENV,
  type TestApp,
  createTestApp,
  seedEntries,
  signAccessToken,
  withBearer,
} from './app.js'

describe('REST and MCP authorization (e2e)', () => {
  let app: TestApp
  let water: string

  beforeAll(async () => {
    app = await createTestApp()
    const db = app.get(Database)
    await seedUser(db, { username: 'ana', password: 'correct-horse-battery-staple' })
    const { waterId } = await seedEntries(db, 'ana')
    water = `/v1/water-entries/${waterId}`
    await app.listen(0, '127.0.0.1')
  })

  afterAll(async () => {
    await app.close()
  })

  const http = () => request(app.getHttpServer())
  const list = () =>
    http()
      .post('/v1/mcp')
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' })

  it('rejects even a correctly signed, unexpired web JWT issued at cutover', async () => {
    const { cutoff } = app.get(Database).identity
    const token = await signAccessToken({ expiresAt: cutoff + 60 })
    await withBearer(http().get('/v1/session'), token).expect(200, { state: 'anonymous' })
    await withBearer(http().get('/v1/settings/profile'), token).expect(401)
    await withBearer(http().get(water), token).expect(401)
    await withBearer(list(), token).expect(401)
    await withBearer(http().post('/v1/logout'), token).expect(204)
  })

  it('rejects a signed non-string scope on both transports', async () => {
    const token = await new SignJWT({ scope: ['water-entries:read'] })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(TEST_ENV.JWT_ISSUER)
      .setAudience(TEST_ENV.JWT_AUDIENCE)
      .setSubject('1')
      .setExpirationTime('10m')
      .sign(new TextEncoder().encode(TEST_ENV.JWT_SECRET))
    expect((await withBearer(http().get('/v1/settings/profile'), token)).status).toBe(401)
    expect((await withBearer(list(), token)).status).toBe(401)
  })

  it('uses the method scope first and the class scope when none is declared on the method', async () => {
    const read = await signAccessToken({ scope: 'water-entries:read' })
    const write = await signAccessToken({ scope: 'water-entries:write' })
    expect((await withBearer(http().get(water), read)).status).toBe(200)
    expect((await withBearer(http().get(water), write)).status).toBe(403)
    const update = () => http().patch(water).send({ amount: 9 })
    expect((await withBearer(update(), read)).status).toBe(403)
    expect((await withBearer(update(), write)).status).toBe(200)
    expect((await withBearer(http().get(water), read)).body).toMatchObject({ amount: 9 })
  })

  it('rejects trailing credentials on REST and MCP', async () => {
    const token = await signAccessToken({ scope: 'water-entries:read' })
    const authorization = `Bearer ${token} extra`
    expect((await http().get(water).set('Authorization', authorization)).status).toBe(401)
    expect((await list().set('Authorization', authorization)).status).toBe(401)
  })

  it('rejects two Authorization headers before dispatch', async () => {
    const token = await signAccessToken({ scope: 'water-entries:read' })
    const url = await app.getUrl()
    const headers = { Authorization: [`Bearer ${token}`, 'Bearer ignored'] }
    for (const [method, path] of [
      ['GET', water],
      ['POST', '/v1/mcp'],
    ] as const) {
      const status = await new Promise((resolve, reject) => {
        const call = send(url + path, { method, headers }, (response) => {
          response.resume()
          resolve(response.statusCode)
        })
        call.on('error', reject)
        call.end()
      })
      expect(status).toBe(401)
    }
  })
})
