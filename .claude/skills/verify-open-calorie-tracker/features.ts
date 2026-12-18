import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import { join } from 'node:path'
import type { CommandName, Method } from './model.ts'
import type { AriaRole } from './roles.ts'

import { view } from './view.ts'

type Result = {
  status?: number | string
  body?: unknown
  error?: string
  next?: string
  aria?: string[]
  settled?: boolean
}

function invoke(command: CommandName, args: string[], failure?: RegExp) {
  const child = childProcess.spawnSync(
    join(import.meta.dirname, 'control-oct.ts'),
    [command, ...args],
    {
      encoding: 'utf8',
    },
  )
  if (child.error) throw child.error
  if (!child.stdout.trim()) throw new Error(command + ' interrupted. ' + child.stderr)
  const result = JSON.parse(child.stdout) as Result
  if (failure) {
    assert.equal(child.status, 1)
    assert.match(result.error ?? '', failure)
  } else {
    if (child.status !== 0)
      throw new Error([result.error ?? command, result.next].filter(Boolean).join('\n'))
    assert.notEqual(result.settled, false, command)
  }
  return result
}

export const run = (command: CommandName, ...args: string[]) => invoke(command, args)
const click = (role: AriaRole, name: string, ...args: string[]) => run('click', role, name, ...args)
const button = (name: string) => click('button', name)
const type = (label: string, value: string) => run('type', 'textbox', label, value)
const page = () => view(run('snapshot').aria ?? [])
const snapshot = (...texts: string[]) => {
  const { aria } = run('snapshot')
  for (const text of texts)
    assert.ok(
      aria?.some((line) => line.includes(text)),
      `Missing in snapshot: ${text}`,
    )
}
const screenshot = (name: string, mobile = false) =>
  run('screenshot', name + '.png', ...(mobile ? ['--mobile'] : []))
const api = (method: Method, path: string, status: number, body?: object) => {
  const result = run('api', method, path, ...(body ? ['--body', JSON.stringify(body)] : []))
  assert.equal(result.status, status, method + ' ' + path)
  return result.body
}
function checkResponse(actual: unknown, expected: unknown, path: string) {
  if (Array.isArray(expected)) {
    assert.ok(Array.isArray(actual), path)
    assert.equal(actual.length, expected.length, path)
    expected.forEach((value: unknown, index) => checkResponse(actual[index], value, path))
  } else if (expected !== null && typeof expected === 'object') {
    assert.ok(actual !== null && typeof actual === 'object', path)
    for (const [key, value] of Object.entries(expected))
      checkResponse((actual as Record<string, unknown>)[key], value, path + '.' + key)
  } else assert.equal(actual, expected, path)
}
const get = (path: string, expected: object) => checkResponse(api('GET', path, 200), expected, path)
const noConnections = () => get('/v1/settings/connections', { enabled: false, connections: [] })
const profile = () => get('/v1/settings/profile', { username: 'ana' })
const loggedOut = (path: string) => invoke('goto', [path], /redirected to \/login/)
const timeZone = 'America/New_York'
const today = () => Temporal.Now.plainDateISO(timeZone)
const daily = (date = today()) => `/v1/daily-log?date=${date.toString()}&timeZone=${timeZone}`

function addFood(name: string, size: string) {
  button('Add food')
  type('Food', name)
  run('type', 'combobox', 'Serving size', size)
  button(`Create “${size}”`)
}

function breakfast(client: 'claude' | 'chatgpt', name: string, size: string, calories: number) {
  run('login')
  addFood(name, size)
  type('Calories per serving', String(calories))
  button(`Add ${calories} kcal`)
  snapshot(name)
  screenshot(client + '-breakfast')
  get(daily(), { entries: [{ name, calories }], totals: { foodEntries: 1, calories } })
  click('link', 'Settings')
  snapshot('ana')
  screenshot(client + '-settings', true)
  noConnections()
}

const keyList = '/v1/settings/api-keys'
const revoke = () => {
  button('Revoke')
  button('Revoke key')
  assert.deepEqual(api('GET', keyList, 200), [])
}

export const features = {
  auth() {
    loggedOut('/register')
    type('Username', 'ana')
    type('Password', 'wrong-password')
    button('Log in')
    snapshot('Invalid username or password')
    type('Password', 'correct-horse-battery-staple')
    button('Log in')
    profile()
    button('Log out')
    loggedOut('/')
    run('reset')
    run('goto', '/')
    type('Username', 'ana')
    type('Password', 'correct-horse-battery-staple')
    type('Confirm password', 'correct-horse-battery-staple')
    button('Create account')
    profile()
    snapshot('Food Log')
    screenshot('auth')
    run('doctor')
  },
  session() {
    run('login')
    snapshot('Food Log')
    get('/v1/session', { state: 'authenticated' })
    profile()
    screenshot('session')
    click('link', 'Settings')
    snapshot('Settings')
    screenshot('session-settings', true)
    api('POST', '/v1/logout', 204)
    api('POST', '/v1/logout', 204)
    button('Log out')
    loggedOut('/')
    run('doctor')
  },
  recovery() {
    run('login')
    get('/v1/session', { state: 'authenticated' })
    click('link', 'Settings')
    snapshot('ana')
    screenshot('recovery-settings')
    profile()
    noConnections()
    api('POST', '/v1/logout', 204)
    get('/v1/session', { state: 'anonymous' })
    run('login')
    snapshot('Food Log')
    screenshot('recovery-login')
    profile()
  },
  'daily-log-water'() {
    run('login')
    button('Add water')
    page().within(
      'dialog "Add water"',
      'paragraph: 0 of 64 fl oz today · 64 to go',
      'button "Glass 8 fl oz → 8 today"',
    )
    button('Glass')
    page().water(8)
    button('Add water')
    type('Amount (fl oz)', '129')
    page().invalidWater()
    screenshot('water-out-of-range')
    type('Amount (fl oz)', '12')
    run('press', 'Enter')
    page().water(20)
    snapshot('Water, 12 fl oz', 'Water, 8 fl oz')
    button('Water, 12 fl oz')
    button('Bottle 16')
    page().water(24)
    button('Water, 8 fl oz')
    button('Delete')
    snapshot('alertdialog "Delete this glass?"')
    button('Keep it')
    snapshot('dialog "Edit water"')
    button('Delete')
    button('Delete 8 fl oz')
    snapshot('Water, 16 fl oz')
    page().water(16)
    get(daily(), { entries: [{ type: 'water', amount: 16 }], totals: { water: 16 } })
    screenshot('daily-log-water')
  },
  'daily-log-food'() {
    run('login')
    screenshot('daily-log-food-before')
    addFood('Greek yogurt', 'cup')
    for (let i = 0; i < 4; i++) button('More servings')
    type('Calories per serving', '33,33')
    button('Nutrients')
    type('Protein g', '12,02')
    snapshot('99.99 kcal')
    button('Add 99.99 kcal')
    button('Add food')
    type('Food', 'Banana')
    run('type', 'combobox', 'Serving size', 'cu')
    button('cup')
    type('Calories per serving', '105')
    button('Add 105 kcal')
    button('Greek yogurt, 99.99 kcal')
    button('Fewer servings')
    button('Fewer servings')
    button('Save 66.66 kcal')
    button('Banana, 105 kcal')
    button('Delete')
    button('Delete 105 kcal')
    snapshot('Greek yogurt, 66.66 kcal', 'cup × 2')
    page().tile('Calories', '66.66 / 1,600 kcal')
    page().within('group "Protein"', 'paragraph: "24.04"', 'paragraph: / 120 g')
    get(daily(), {
      entries: [
        { name: 'Greek yogurt', servingSize: 'cup', quantity: 2, calories: 66.66, protein: 24.04 },
      ],
      totals: { foodEntries: 1, calories: 66.66, protein: 24.04 },
    })
    get('/v1/serving-sizes', [{ name: 'cup' }])
    screenshot('daily-log-food')
  },
  'day-navigation'() {
    const date = today()
    const monday = date.subtract({ days: date.dayOfWeek + 6 })
    run('login')
    page().day(date.toString(), 'This')
    button('Previous week')
    page().day(date.subtract({ days: 7 }).toString(), 'Last')
    button(monday.toString())
    page().day(monday.toString(), 'Last')
    button('Add water')
    button('Bottle')
    addFood('Toast', 'slice')
    type('Calories per serving', '120')
    button('Add 120 kcal')
    snapshot('Toast, 120 kcal', 'Water, 16 fl oz')
    page().water(16)
    page().tile('Calories', '120 / 1,600 kcal')
    page().day(monday.toString(), 'Last')
    run('press', 'Home')
    screenshot('day-navigation')
    button('Today')
    snapshot('No entries for this day')
    page().day(date.toString(), 'This')
    button('Next week')
    page().day(date.add({ days: 7 }).toString(), 'Next')
    button('Today')
    page().day(date.toString(), 'This')
    get(daily(monday), { totals: { calories: 120, water: 16 } })
    get(daily(date), { entries: [], totals: { foodEntries: 0, water: 0 } })
    const days = Array.from({ length: date.dayOfWeek + 7 }, (_, i) => ({
      date: monday.add({ days: i }).toString(),
      calories: i === 0 ? 120 : 0,
    }))
    get(
      `/v1/daily-summaries?from=${monday.toString()}&to=${date.toString()}&timeZone=${timeZone}`,
      { days },
    )
  },
  settings() {
    run('login')
    click('link', 'Settings')
    noConnections()
    type('Calories', '1850.5')
    page().invalidGoal()
    screenshot('settings-invalid-goal')
    type('Calories', '1600')
    type('Water', '80')
    run('press', 'Enter')
    page().within('form "Daily goals"', 'paragraph: Daily goals saved.')
    get('/v1/settings/daily-goals', { water: 80 })
    button('Create API key')
    type('Name', 'Shortcuts')
    click('radio', '30 days')
    button('Create key')
    button('Done')
    const keys = api('GET', keyList, 200) as { key: string }[]
    const apiKey = keys[0]?.key
    assert.ok(apiKey)
    api('POST', '/v1/token', 200, { apiKey })
    run('goto', '/settings')
    snapshot('Shortcuts')
    revoke()
    api('POST', '/v1/token', 401, { apiKey })
    button('Change password')
    type('Current password', 'correct-horse-battery-staple')
    const password = 'battery-horse-staple-2'
    type('New password', password)
    type('Confirm new password', password)
    button('Change password')
    page().passwordChanged()
    screenshot('settings')
    invoke('login', [], /Invalid username or password/)
    run('login', '--password', password)
    snapshot('Food Log')
    get(daily(), { goals: { water: 80 } })
    page().water(0, 80)
  },
  'settings-keys'() {
    run('login')
    click('link', 'Settings')
    button('Create API key')
    type('Name', 'Water tracker')
    click('radio', 'MCP only')
    click('checkbox', 'Log water')
    snapshot('Log water')
    screenshot('mcp-water')
    screenshot('mcp-water-mobile', true)
    button('Create key')
    button('Done')
    run('goto', '/settings')
    const keys = api('GET', keyList, 200) as { operations: string[] }[]
    assert.equal(keys.length, 1)
    assert.deepEqual(keys[0]?.operations, ['log_water'])
    revoke()
  },
  'weight-goal'() {
    const date = today().toString()
    const past = today().subtract({ days: 7 }).toString()
    run('login')
    click('link', 'Weight')
    snapshot('No weigh-ins yet')
    screenshot('weight-goal-before')
    click('link', 'Settings', '--nth', '1')
    type('Starting weight', '180')
    type('Goal weight', '165')
    run('press', 'Enter')
    page().weightSaved()
    get('/v1/settings/weight-goal', { startWeight: 180, goalWeight: 165, startDate: date })
    click('link', 'Weight')
    type("Today's weight", '176,4')
    button('Save')
    page().exact('paragraph: Saved today')
    page().weight(176.4, 3.6, 11.4, 24)
    get('/v1/weight-history', { stats: { current: 176.4, lost: 3.6, toGo: 11.4, progress: 24 } })
    screenshot('weight-goal-after')
    screenshot('weight-goal-after-mobile', true)
    type("Today's weight", '175.2')
    button('Save')
    page().weight(175.2, 4.8, 10.2, 32)
    get('/v1/weight-history', { entries: [{ date, weight: 175.2 }] })
    api('POST', '/v1/weight-entries', 200, { weight: 181, date: past, timeZone })
    run('goto', '/weight')
    snapshot('radio "90D" [checked]', 'img "Weight chart"')
    click('radio', 'All')
    type("Today's weight", '164')
    button('Save')
    snapshot('Goal reached', 'Weight chart')
    page().weight(164, 16, 0, 100)
    get('/v1/weight-history', {
      stats: { current: 164, lost: 16, toGo: 0, progress: 100 },
      entries: [
        { date: past, weight: 181 },
        { date, weight: 164 },
      ],
    })
    screenshot('weight-goal-reached')
  },
  oauth() {
    run('login')
    snapshot('Food Log')
    screenshot('oauth-diary')
    for (const path of [
      '/.well-known/oauth-protected-resource',
      '/.well-known/oauth-protected-resource/mcp',
      '/.well-known/oauth-authorization-server/api/auth',
      '/api/auth/oauth2/authorize',
      '/connect',
    ])
      api('GET', path, 404)
    for (const path of ['/api/auth/oauth2/token', '/api/auth/oauth2/revoke', '/mcp'])
      api('POST', path, 404, {})
    click('link', 'Settings')
    snapshot('Settings')
    screenshot('oauth-settings', true)
    noConnections()
  },
  claude: () => breakfast('claude', 'Oatmeal', 'bowl', 150),
  chatgpt: () => breakfast('chatgpt', 'Greek yogurt', 'cup', 125),
}
