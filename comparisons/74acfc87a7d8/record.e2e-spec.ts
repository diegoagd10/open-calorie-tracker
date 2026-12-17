// Records a video of real MCP calls against the API under test. Not committed.
// Run: VIDEO_DIR=... VIDEO_LABEL=... pnpm exec vp test run test/record.e2e-spec.ts
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  ENTRY_DELETED_MESSAGE,
  GENERIC_ERROR_MESSAGE,
} from '@open-calorie-tracker/shared'
import request from 'supertest'
import { it, onTestFinished, vi } from 'vite-plus/test'
import { z } from 'zod'
import { FoodEntriesService } from '../src/food-entries/food-entries.service.js'
import { oauthHttpFixture } from './oauth-client-flow.js'
import { claude } from './oauth-clients.js'

const repo = join(import.meta.dirname, '../../..')
const { chromium } = createRequire(join(repo, 'apps/web/package.json'))('playwright')
const food = { name: 'Toast', quantity: 1, calories: 70, servingSize: 'slice' }
const loggedAt = '2026-10-26T13:00:00Z'
const day = { date: '2026-10-26', timeZone: 'America/New_York' }
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;background:#0b1433;color:#eef1fb;font:17px/1.45 system-ui,sans-serif;padding:26px 34px}
h1{font-size:26px;margin:0 0 4px}.sub{color:#a9b3d6;margin:0 0 14px}
.scene{margin:14px 0 6px;font-weight:700;color:#f7e463;font-size:18px}
.step{display:grid;grid-template-columns:28px 1fr;gap:8px;margin:7px 0;padding:8px 12px;border-radius:8px;background:#121d45;border:1px solid #26346b}
.n{color:#a9b3d6}.req{font-family:ui-monospace,monospace;font-size:14.5px;color:#cfd6f5}
.res{font-family:ui-monospace,monospace;font-size:15px;margin-top:3px}
.ok{color:#4fc1c6}.bad{color:#ff6a50;font-weight:700}.mut{color:#a9b3d6;font-size:14px}
.verdict{margin-top:3px;font-size:14.5px}
</style></head><body><h1 id="t"></h1><p class="sub" id="s"></p><div id="log"></div></body></html>`

it('records the MCP error scenarios', { timeout: 300_000 }, async () => {
  const browser = await chromium.launch()
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    recordVideo: { dir: process.env.VIDEO_DIR!, size: { width: 1280, height: 900 } },
  })
  const page = await context.newPage()
  await page.setContent(PAGE)
  await page.evaluate(
    ([t, s]) => {
      document.getElementById('t')!.textContent = t!
      document.getElementById('s')!.textContent = s!
    },
    [process.env.VIDEO_LABEL ?? '', 'Llamadas HTTP reales a la API (Nest + SQLite). Las respuestas aparecen cuando llegan.'],
  )
  let n = 0
  const scene = async (text: string) => {
    await page.evaluate((text) => {
      const d = document.createElement('div')
      d.className = 'scene'
      d.textContent = text
      document.getElementById('log')!.append(d)
    }, text)
    await pause(900)
  }
  const show = async (what: string, req: string, res: string, expected?: string) => {
    n += 1
    const pass = expected === undefined ? undefined : res === expected
    await page.evaluate(
      ({ n, what, req, res, expected, pass }) => {
        const d = document.createElement('div')
        d.className = 'step'
        const verdict =
          expected === undefined
            ? ''
            : `<div class="verdict ${pass ? 'ok' : 'bad'}">${pass ? '✓' : '✗'} esperado: ${expected}</div>`
        const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
        d.innerHTML = `<div class="n">${n}</div><div><div>${esc(what)}</div><div class="req">→ ${esc(req)}</div><div class="res ${pass === false ? 'bad' : 'ok'}">← ${esc(res)}</div>${verdict}</div>`
        document.getElementById('log')!.append(d)
        window.scrollTo(0, document.body.scrollHeight)
      },
      { n, what, req, res, expected, pass },
    )
    await pause(expected === undefined ? 1300 : 2600)
  }

  const world = async (mode: 'append' | 'granular') => {
    const dir = await mkdtemp(join(tmpdir(), 'oct-video-'))
    onTestFinished(() => rm(dir, { recursive: true, force: true }))
    const fixture = await oauthHttpFixture('file:' + join(dir, 'diary.db'), mode)
    const { app, connect } = await fixture.openHttp()
    onTestFinished(() => app.close())
    const http = request(app.getHttpServer())
    const login = await http.post('/v1/login').send(fixture.credentials).expect(200)
    const owner = 'Bearer ' + z.object({ accessToken: z.string() }).parse(login.body).accessToken
    const client = (path: string, bearer: string) => async (name: string, args: object) => {
      const response = await http
        .post(path)
        .set('Authorization', 'Bearer ' + bearer)
        .set('Accept', 'application/json, text/event-stream')
        .set('MCP-Protocol-Version', '2025-06-18')
        .send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })
      const body = response.body as {
        result?: { isError?: boolean; content: { text: string }[]; structuredContent?: { id?: number } }
        error?: { code: number; message: string }
      }
      const text = body.result
        ? body.result.isError
          ? body.result.content[0]!.text
          : `ok, entrada #${body.result.structuredContent?.id}`
        : `error JSON-RPC ${body.error!.code}: "${body.error!.message}"`
      return { status: response.status, text, id: body.result?.structuredContent?.id }
    }
    return {
      oauth: async (scopes: string[]) =>
        client('/mcp', (await connect(claude, fixture.credentials, scopes)).access_token),
      key: async (operations: string[]) => {
        const created = await http
          .post('/v1/settings/api-keys')
          .set('Authorization', owner)
          .send({ name: 'Video', expiresIn: '30d', operations })
          .expect(201)
        return client('/v1/mcp', z.object({ key: z.string() }).parse(created.body).key)
      },
      remove: async (id: number) =>
        (await http.delete('/v1/food-entries/' + id).set('Authorization', owner)).status,
      entries: async () => {
        const log = await http.get('/v1/daily-log').query(day).set('Authorization', owner)
        return z.object({ entries: z.array(z.object({ id: z.number() })) }).parse(log.body).entries
      },
    }
  }

  // Scene 1: the legacy client from the review finding
  await scene('Cliente antiguo: Claude conectado con OAuth en modo append (meals:read meals:append)')
  const a = await world('append')
  const legacy = await a.oauth(['meals:read', 'meals:append', 'offline_access'])
  await show('El dueño aprueba la conexión de Claude', 'OAuth: meals:read meals:append offline_access', 'token emitido')
  const args = { ...food, loggedAt, requestId: randomUUID() }
  const first = await legacy('log_food', args)
  await show('Claude registra un pan tostado', `POST /mcp tools/call log_food {name: "Toast", requestId: ${args.requestId.slice(0, 8)}…}`, `HTTP ${first.status} · ${first.text}`)
  const removed = await a.remove(first.id!)
  await show('El dueño borra la entrada desde OCT', `DELETE /v1/food-entries/${first.id}`, `HTTP ${removed}`)
  const retry = await legacy('log_food', args)
  await show('Claude reintenta con el mismo requestId', `POST /mcp tools/call log_food {requestId: ${args.requestId.slice(0, 8)}… (el mismo)}`, retry.text, GENERIC_ERROR_MESSAGE)
  const invalid = await legacy('log_food', { ...args, requestId: randomUUID(), quantity: 0 })
  await show('Claude manda una cantidad inválida', 'POST /mcp tools/call log_food {quantity: 0}', invalid.text, 'Invalid tool arguments')
  await show('El diario no tiene entradas nuevas', 'GET /v1/daily-log', `${(await a.entries()).length} entradas`)

  // Scene 2: new clients
  await scene('Clientes nuevos: OAuth granular (mcp:*) y llave limitada, con log_food y delete_food_entry')
  const g = await world('granular')
  const ops = ['log_food', 'delete_food_entry']
  const clients = [
    ['OAuth granular', await g.oauth(ops.map((o) => 'mcp:' + o))],
    ['Llave limitada', await g.key(ops)],
  ] as const
  for (const [label, call] of clients) {
    const args = { ...food, loggedAt, requestId: randomUUID() }
    const saved = await call('log_food', args)
    await call('delete_food_entry', { id: saved.id })
    const again = await call('log_food', args)
    await show(`${label}: registra, borra y reintenta con el mismo requestId`, 'tools/call log_food (reintento)', again.text, ENTRY_DELETED_MESSAGE)
  }
  const spy = vi
    .spyOn(FoodEntriesService.prototype, 'append')
    .mockRejectedValue(new Error('SQLITE_BUSY: database is locked'))
  for (const [label, call] of clients) {
    const crashed = await call('log_food', { ...food, loggedAt, requestId: randomUUID() })
    await show(`${label}: la base de datos falla (fallo simulado en FoodEntriesService.append)`, 'tools/call log_food', crashed.text, GENERIC_ERROR_MESSAGE)
  }
  spy.mockRestore()
  await pause(2500)
  await context.close()
  await browser.close()
})
