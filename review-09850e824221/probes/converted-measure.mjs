// Run from an OCT checkout with Node 26. Give the web port and exact SHA of each clean control-oct instance.
import { availableParallelism, loadavg, tmpdir } from 'node:os'
import { randomBytes, randomUUID } from 'node:crypto'
import { writeFileSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
const { SEED_USER, signAccessToken } = await import(resolve('apps/web/test/fixtures.ts'))
const [out, select, ...targets] = process.argv.slice(2)
if (
  !out ||
  !/^[LKMS]+$/.test(select) ||
  targets.length < 1 ||
  targets.length > 2 ||
  targets.some((t) => !/^\d{4,5}:[0-9a-f]{40}$/.test(t))
) {
  throw Error('Usage: node measure.mjs output.json LKMS webPort:fullSHA [candidateWebPort:fullSHA]')
}
const tools =
  'get_daily_log log_food get_food_entry update_food_entry delete_food_entry log_water get_water_entry update_water_entry delete_water_entry log_weight get_weight_history list_serving_sizes create_serving_size get_product'.split(
    ' ',
  )
const protocolVersion = '2025-06-18'
const loggedAt = '2026-01-22T16:00:00.000Z'
class ProbeFailure extends Error {}
const expect = (ok, msg) => {
  if (!ok) throw new ProbeFailure(msg)
}
const cleanup = []
const report = {
  started: new Date().toISOString(),
  node: process.version,
  cpus: availableParallelism(),
  load: loadavg(),
  select,
  unit: 'ms',
  clock: 'performance.now',
  samples: 50,
  warmups: 5,
  concurrency: 1,
  burst: 5,
  repeats: 3,
  endpoint: 'local control-oct production build with seed fixtures, startup excluded',
  threshold:
    'For existing operations, median p95 <= baseline + max(baseline * 0.20, 10 ms). Reject any unexpected error. No speedup claim.',
  runs: [],
  errors: [],
  status: 'running',
}
const save = () => writeFileSync(out, JSON.stringify(report, null, 2) + '\n')
async function prepare(target) {
  const [port, sha] = target.split(':')
  const state = JSON.parse(readFileSync(tmpdir() + '/oct-verify-' + port + '/state.json', 'utf8'))
  expect(
    state.source.clean &&
      state.source.commit === sha &&
      state.apiUrl === 'http://localhost:' + (+port + 1) &&
      state.webUrl === 'http://localhost:' + port,
    'clean source and exact commit required',
  )
  const api = 'http://127.0.0.1:' + (+port + 1) + '/v1'
  const ops = {}
  async function request(
    path,
    { token, body, method = body ? 'POST' : 'GET', status = [200], headers } = {},
  ) {
    const response = await fetch(api + path, {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...headers,
      },
      body: JSON.stringify(body),
    })
    expect(
      status.includes(response.status),
      method + ' ' + path + ' received HTTP ' + response.status,
    )
    return response.status === 204 ? null : response.json()
  }
  expect((await request('/setup')).needsSetup === false, 'seed required')
  const login = async () => {
    const result = await request('/login', { body: SEED_USER })
    expect(typeof result.accessToken === 'string' && result.accessToken.length > 0, 'login result')
    if (port === '4740' && result.accessToken.startsWith('oct_web_')) cleanup.push(() => request('/logout', {method:'POST', token:result.accessToken, status:[204]})); return result.accessToken
  }
  const session = await login()
  expect(
    (await request('/settings/profile', { token: session })).username === SEED_USER.username,
    'profile',
  )
  if (select.includes('L')) {
    ops['L.login.200'] = login
    ops['L.login.401'] = async () => {
      const username = 'probe' + randomBytes(10).toString('hex')
      const error = await request('/login', { body: { ...SEED_USER, username }, status: [401] })
      expect(
        error.message === 'Invalid username or password' && !error.accessToken,
        'login rejection',
      )
    }
  }
  if (select.includes('S')) {
    const expired = await signAccessToken(Math.floor(Date.now() / 1000) - 60)
    async function navigate(value, invalid) {
      const options = {
        headers: { Cookie: 'access_token=' + value },
        redirect: 'manual',
        signal: AbortSignal.timeout(15000),
      }
      let response = await fetch(state.webUrl + '/', options)
      if (invalid) {
        expect(
          response.status === 307 &&
            new URL(response.headers.get('location'), state.webUrl).pathname === '/login',
          'expired redirect ' + response.status,
        )
        await response.text()
        response = await fetch(state.webUrl + '/login', options)
      }
      const html = await response.text()
      expect(
        response.status === 200 && response.headers.get('content-type').includes('text/html'),
        'HTML status',
      )
      expect(
        invalid
          ? html.includes('Log in') && !html.includes('Log out')
          : html.includes('Food Log') && html.includes('Log out'),
        'session HTML',
      )
    }
    ops['S.diary.200'] = () => navigate(session, false)
    ops['S.expired.307.200'] = () => navigate(expired, true)
  }
  if (/[KM]/.test(select)) {
    async function add(path, body) {
      const result = await request(path, { body, token: session, status: [201] })
      expect(Number.isSafeInteger(result.id) && result.id > 0, 'created id')
      cleanup.push(() =>
        request(path + '/' + result.id, { token: session, method: 'DELETE', status: [204] }),
      )
      return result
    }
    const key = await add('/settings/api-keys', { name: 'Probe ' + randomUUID(), expiresIn: '30d' })
    async function exchange() {
      const result = await request('/token', { body: { apiKey: key.key } })
      expect(
        result.tokenType === 'Bearer' &&
          result.expiresIn === 600 &&
          result.accessToken &&
          result.scopes.includes('water-entries:read'),
        'token exchange',
      )
      if (port === '4740' && result.accessToken.startsWith('oct_web_')) cleanup.push(() => request('/logout', {method:'POST', token:result.accessToken, status:[204]})); return result.accessToken
    }
    const token = await exchange()
    if (select.includes('K')) {
      const water = await add('/water-entries', { amount: 8, loggedAt, requestId: randomUUID() })
      ops['K.exchange.200'] = exchange
      ops['K.water.200'] = async () => {
        const got = await request('/water-entries/' + water.id, { token })
        expect(got.id === water.id && got.amount === 8 && got.loggedAt === loggedAt, 'water read')
      }
    }
    if (select.includes('M')) {
      const serving = await request('/serving-sizes', {
        token: session,
        body: { name: '1 cup' },
        status: [200, 201],
      })
      const food = await add('/food-entries', {
        name: 'Oats',
        servingSizeId: serving.id,
        quantity: 2,
        calories: 150,
        loggedAt,
        requestId: randomUUID(),
      })
      const expectedFood = await request('/food-entries/' + food.id, { token: session })
      expect(expectedFood.calories === 150 && expectedFood.name === 'Oats', 'food setup')
      async function rpc(method, params) {
        const body = await request('/mcp', {
          token,
          body: { jsonrpc: '2.0', id: 1, method, params },
          headers: {
            accept: 'application/json, text/event-stream',
            'MCP-Protocol-Version': protocolVersion,
          },
        })
        expect(
          body.id === 1 &&
            body.jsonrpc === '2.0' &&
            !body.error &&
            body.result &&
            !body.result.isError,
          'MCP ' + method,
        )
        return body.result
      }
      ops['M.initialize.200'] = async () => {
        const r = await rpc('initialize', {
          protocolVersion,
          capabilities: {},
          clientInfo: { name: 'probe', version: '1.0.0' },
        })
        expect(r.serverInfo.name === 'open-calorie-tracker' && r.capabilities.tools, 'initialize')
      }
      ops['M.list.200'] = async () => {
        const r = await rpc('tools/list', {})
        expect(
          isDeepStrictEqual(r.tools.map((t) => t.name).sort(), [...tools].sort()),
          '14 tool names',
        )
      }
      ops['M.read.200'] = async () => {
        const r = await rpc('tools/call', { name: 'get_food_entry', arguments: { id: food.id } })
        expect(isDeepStrictEqual(r.structuredContent, expectedFood), 'food read')
      }
    }
  }
  return { port, sha, ops }
}
const quantile = (values, p) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1]
const measure = async (op) => {
  const start = performance.now()
  await op()
  return Number((performance.now() - start).toFixed(4))
}
try {
  save()
  const servers = []
  for (const t of targets) servers.push(await prepare(t))
  for (let round = 1; round <= report.repeats; round++) {
    for (const { port, sha, ops } of round % 2 ? servers : [...servers].reverse()) {
      const run = { round, sha, port, load: loadavg(), routes: {} }
      report.runs.push(run)
      for (const [name, op] of Object.entries(ops)) {
        for (let w = 0; w < report.warmups; w++) await op()
        const samples = []
        for (let i = 0; i < report.samples; i++) samples.push(await measure(op))
        const burst = await Promise.all(Array.from({ length: report.burst }, () => measure(op)))
        run.routes[name] = {
          p50: quantile(samples, 0.5),
          p95: quantile(samples, 0.95),
          samples,
          burst,
        }
        console.log(round, sha.slice(0, 7), name, 'p95', run.routes[name].p95)
        save()
      }
    }
  }
  report.status = 'measured'
} catch (err) {
  report.errors.push(
    err instanceof ProbeFailure
      ? err.message
      : 'Unexpected error in request, fixture or response format',
  )
  report.status = 'failed'
} finally {
  for (const remove of cleanup.reverse()) {
    try {
      await remove()
    } catch {
      report.status = 'failed'
      report.errors.push('cleanup failed')
    }
  }
  report.finished = new Date().toISOString()
  save()
  if (report.status === 'failed') {
    console.log(report.errors)
    process.exitCode = 1
  }
}
