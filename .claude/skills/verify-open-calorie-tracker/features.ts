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
  url?: string
  selectedDay?: { date: string; description: string }
  aria?: string[]
  entryTexts?: string[]
  diaryStatus?: number[]
  connectionAccess?: { status: number; disabled: boolean }[]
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
const page = (path?: string) => {
  const result = run('snapshot')
  if (path) assert.equal(new URL(result.url ?? '').pathname, path)
  return view(result.aria ?? [])
}
const heading = (name: string, path: string) => page(path).exact('heading "' + name + '" [level=1]')
const ownerSettings = () => {
  const aria = run('snapshot').aria ?? []
  assert.ok(
    aria.some((line) => /^\s*- textbox "Username(?: Username)?" \[disabled\]: ana$/.test(line)),
    'disabled owner username',
  )
}
const snapshot = (...texts: string[]) => {
  const { aria } = run('snapshot')
  for (const text of texts)
    assert.ok(
      aria?.some((line) => line.includes(text)),
      `Missing in snapshot: ${text}`,
    )
}
const captureFolder = 'run-' + Date.now() + '-' + process.pid
const screenshot = (name: string, path: '/' | '/settings' | '/weight' = '/', mobile = false) => {
  const capture = run(
    'screenshot',
    captureFolder + '/' + name + '.png',
    ...(mobile ? ['--mobile'] : []),
  )
  assert.equal(new URL(capture.url ?? '').pathname, path, 'unexpected page in ' + name)
}
const api = (method: Method, path: string, status: number, body?: object) => {
  const result = run('api', method, path, ...(body ? ['--body', JSON.stringify(body)] : []))
  assert.equal(result.status, status, method + ' ' + path)
  if (status === 204) assert.equal(result.body, '')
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

function verifyWater(amounts: number[]) {
  const log = run('snapshot')
  const entries = view(log.aria ?? [])
  const water = amounts.reduce((sum, amount) => sum + amount, 0)
  entries.waterEntries(amounts, log.entryTexts ?? [])
  entries.water(water)
  get(daily(), { entries: amounts.map((amount) => ({ type: 'water', amount })), totals: { water } })
}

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
  heading('Settings', '/settings')
  ownerSettings()
  screenshot(client + '-settings', '/settings', true)
  noConnections()
}

const keyList = '/v1/settings/api-keys'
const revoke = () => {
  button('Revoke')
  button('Revoke key')
  page().exact('paragraph: No API keys yet')
  assert.deepEqual(api('GET', keyList, 200), [])
}

export const features = {
  auth() {
    loggedOut('/register')
    type('Username', 'ana')
    type('Password', 'wrong-password')
    button('Log in')
    page('/login').within('form "Log in"', 'alert: Invalid username or password')
    type('Password', 'correct-horse-battery-staple')
    button('Log in')
    heading('Food Log', '/')
    profile()
    button('Log out')
    loggedOut('/')
    run('reset')
    run('goto', '/')
    heading('Create account', '/register')
    type('Username', 'ana')
    type('Password', 'correct-horse-battery-staple')
    type('Confirm password', 'correct-horse-battery-staple')
    button('Create account')
    profile()
    heading('Food Log', '/')
    screenshot('auth')
    run('doctor')
  },
  session() {
    run('login')
    heading('Food Log', '/')
    get('/v1/session', { state: 'authenticated' })
    profile()
    screenshot('session')
    click('link', 'Settings')
    heading('Settings', '/settings')
    screenshot('session-settings', '/settings', true)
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
    ownerSettings()
    screenshot('recovery-settings', '/settings')
    profile()
    noConnections()
    api('POST', '/v1/logout', 204)
    get('/v1/session', { state: 'anonymous' })
    run('login')
    heading('Food Log', '/')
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
    verifyWater([12, 8])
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
    verifyWater([16])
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
    page().within(
      'dialog "Add food"',
      'paragraph: 3 × 33.33 kcal = 99.99 kcal',
      'paragraph: "With 99.99 kcal: 99.99 / 1,600 kcal"',
      'button "Add 99.99 kcal"',
    )
    button('Add 99.99 kcal')
    page().tile('Calories', '99.99 / 1,600 kcal')
    page().within('group "Protein"', 'paragraph: "36.06"', 'paragraph: / 120 g')
    button('Add food')
    type('Food', 'Banana')
    run('type', 'combobox', 'Serving size', 'cu')
    page().exact('paragraph: Matching serving sizes')
    button('cup')
    type('Calories per serving', '105')
    button('Add 105 kcal')
    button('Greek yogurt, 99.99 kcal')
    page().within('dialog "Edit food"', 'paragraph: 3 × 33.33 kcal = 99.99 kcal')
    page().within('textbox "Calories per serving"', 'text: "33.33"')
    button('Nutrients')
    page().within('textbox "Protein g"', 'text: "12.02"')
    button('Fewer servings')
    button('Fewer servings')
    page().within(
      'dialog "Edit food"',
      'paragraph: "With 66.66 kcal: 171.66 / 1,600 kcal"',
      'button "Save 66.66 kcal"',
    )
    button('Save 66.66 kcal')
    button('Banana, 105 kcal')
    button('Delete')
    snapshot('alertdialog "Delete this food?"')
    button('Delete 105 kcal')
    page().onlyFood('Greek yogurt', 66.66, 'cup', 2)
    page().tile('Calories', '66.66 / 1,600 kcal')
    page().within('group "Protein"', 'paragraph: "24.04"', 'paragraph: / 120 g')
    get(daily(), {
      entries: [
        {
          name: 'Greek yogurt',
          servingSize: 'cup',
          quantity: 2,
          calories: 66.66,
          protein: 24.04,
          perServing: { calories: 33.33, protein: 12.02 },
        },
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
    assert.deepEqual(run('snapshot').selectedDay, {
      date: monday.toString(),
      description: '120 of 1,600 kcal',
    })
    run('press', 'Home')
    screenshot('day-navigation')
    button('Today')
    snapshot('No entries for this day')
    page().day(date.toString(), 'This')
    button('Next week')
    page().day(date.add({ days: 7 }).toString(), 'Next')
    button('Today')
    page().day(date.toString(), 'This')
    const logged = api('GET', daily(monday), 200) as { entries: { loggedAt: string }[] }
    checkResponse(logged, { totals: { calories: 120, water: 16, foodEntries: 1 } }, 'selected day')
    assert.equal(logged.entries.length, 2)
    for (const row of logged.entries)
      assert.equal(
        Temporal.Instant.from(row.loggedAt).toZonedDateTimeISO(timeZone).toPlainDate().toString(),
        monday.toString(),
      )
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
    ownerSettings()
    const previous = api('GET', '/v1/settings/daily-goals', 200) as Record<string, number>
    type('Calories', '1850.5')
    page().invalidGoal()
    type('Water', '80')
    page().invalidGoal()
    page().within('form "Daily goals"', 'textbox "Water": "80"')
    get('/v1/settings/daily-goals', previous)
    screenshot('settings-invalid-goal', '/settings')
    type('Calories', '1600')
    run('press', 'Enter')
    page().within('form "Daily goals"', 'paragraph: Daily goals saved.', 'textbox "Water": "80"')
    get('/v1/settings/daily-goals', { ...previous, water: 80 })
    button('Create API key')
    type('Name', 'Shortcuts')
    click('radio', '30 days')
    button('Create key')
    const created = run('snapshot').aria ?? []
    button('Done')
    snapshot('Shortcuts New', 'Created today · Never used · Expires ')
    const keys = api('GET', keyList, 200) as { key: string }[]
    const apiKey = keys[0]?.key
    assert.ok(apiKey)
    assert.ok(
      created.some((line) => line.includes('textbox "Your API key"') && line.endsWith(apiKey)),
      'Key created must display the issued key',
    )
    api('POST', '/v1/token', 200, { apiKey })
    run('goto', '/settings')
    snapshot('Shortcuts', 'Created today · Last used just now · Expires ')
    revoke()
    api('POST', '/v1/token', 401, { apiKey })
    button('Change password')
    type('Current password', 'correct-horse-battery-staple')
    const password = 'battery-horse-staple-2'
    type('New password', password)
    type('Confirm new password', password)
    button('Change password')
    page().passwordChanged()
    screenshot('settings', '/settings')
    invoke('login', [], /Invalid username or password/)
    run('login', '--password', password)
    heading('Food Log', '/')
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
    page().exact('checkbox "Log water" [checked]')
    screenshot('mcp-water', '/settings')
    screenshot('mcp-water-mobile', '/settings', true)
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
    screenshot('weight-goal-before', '/weight')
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
    screenshot('weight-goal-after', '/weight')
    screenshot('weight-goal-after-mobile', '/weight', true)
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
    screenshot('weight-goal-reached', '/weight')
  },
  oauth() {
    const { diaryStatus } = run('login')
    assert.ok(
      diaryStatus?.length && diaryStatus.every((status) => status === 200),
      'GET /api/daily-log ' + JSON.stringify(diaryStatus),
    )
    const diary = page('/')
    diary.exact('heading "Food Log" [level=1]')
    diary.emptyDiary()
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
    const { connectionAccess } = click('link', 'Settings')
    assert.deepEqual(
      connectionAccess,
      [{ status: 200, disabled: true }],
      'GET /api/connections/tools',
    )
    const settings = page('/settings')
    settings.exact('heading "Settings" [level=1]')
    settings.noConnectedApps()
    screenshot('oauth-settings', '/settings', true)
    noConnections()
  },
  claude: () => breakfast('claude', 'Oatmeal', 'bowl', 150),
  chatgpt: () => breakfast('chatgpt', 'Greek yogurt', 'cup', 125),
}
