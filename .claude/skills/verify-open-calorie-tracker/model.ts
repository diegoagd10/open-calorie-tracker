import { renameSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { type AriaRole, isAriaRole } from './roles.ts'

export const FLAGS = {
  url: { type: 'string' },
  docker: { type: 'boolean' },
  help: { type: 'boolean' },
  'dry-run': { type: 'boolean' },
  username: { type: 'string' },
  password: { type: 'string' },
  mobile: { type: 'boolean' },
  body: { type: 'string' },
  nth: { type: 'string' },
  pr: { type: 'string' },
} as const
export type Flag = keyof typeof FLAGS

export type CommandName =
  | 'up'
  | 'doctor'
  | 'down'
  | 'reset'
  | 'seed'
  | 'login'
  | 'goto'
  | 'snapshot'
  | 'click'
  | 'type'
  | 'press'
  | 'screenshot'
  | 'api'
  | 'publish'
export type RecordedCommand = Exclude<CommandName, 'up' | 'down' | 'publish'>
export type Command = { usage: string; summary: string; flags?: readonly Flag[] }

export type Target = { role: AriaRole; name: string; nth: number | undefined }
export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const
export type Method = (typeof METHODS)[number]

export type Request = { instance: Instance } & (
  | { command: 'up'; docker: boolean }
  | { command: 'doctor' | 'reset' | 'snapshot' }
  | { command: 'seed'; entry: Record<string, unknown> }
  | { command: 'down'; dryRun: boolean }
  | { command: 'login'; username: string | undefined; password: string | undefined }
  | { command: 'goto'; path: string }
  | { command: 'click'; target: Target }
  | { command: 'type'; target: Target; text: string }
  | { command: 'press'; key: string }
  | { command: 'screenshot'; path: string | undefined; mobile: boolean }
  | { command: 'api'; method: Method; path: string; body: unknown }
  | { command: 'publish'; pr: number }
)

export type Ports = { web: number; api: number; cdp: number }
export type Urls = { web: string; api: string; cdp: string }
export type Instance = {
  webPort: number
  project: string
  ports: Ports
  urls: Urls
  dataDir: string
  stateFile: string
  evidenceDir: string
}

export type ProcessIdentity = { sid: number; startTime: string | undefined }
export type ProcessRecord = ProcessIdentity & { port: number; log: string }
export type ProcessName = 'api' | 'web' | 'browser'
export type App = 'local' | 'docker'
export const APPS: readonly App[] = ['local', 'docker']

export type Source = { commit: string; clean: boolean }

export type State = {
  app: App
  repo: string
  source: Source
  dataDir: string
  evidenceDir: string
  webUrl: string
  apiUrl: string
  cdpUrl: string
  seedUser: { username: string; password: string }
  startedAt: string
  jobs?: Partial<Record<'build' | 'seed', ProcessIdentity>>
  processes: Partial<Record<ProcessName, ProcessRecord>>
}

export type Entry = Pick<State, 'source' | 'app' | 'startedAt'> & {
  at: string
  run?: string
  command: RecordedCommand
  argv: string[]
  ok: boolean
  result: unknown
}

export type Check = { name: string; ok: boolean; detail?: string; next?: string }

export const DEFAULT_URL = 'http://localhost:3000'
const PORT_OFFSETS: Ports = { web: 0, api: 1, cdp: 2 }
const MIN_PORT = 1024
const MAX_PORT = 65_535 - Math.max(...Object.values(PORT_OFFSETS))

export const COMMANDS: Record<CommandName, Command> = {
  up: {
    usage: 'control-oct.ts up [--docker] [--url URL]',
    summary:
      "Builds the app, starts a seeded API, the web app and a headless Chromium on the URL's port P, P+1 and P+2, and waits until they are usable. --docker runs the API and the web app from the production images instead of this checkout. Reports and exits 0 when already up and healthy.",
    flags: ['docker'],
  },
  doctor: {
    usage: 'control-oct.ts doctor [--url URL]',
    summary:
      'Read-only. Checks the processes or containers, port ownership, API, web app, seed user login and CDP endpoint of the instance on URL.',
  },
  down: {
    usage: 'control-oct.ts down [--url URL] [--dry-run]',
    summary:
      'Stops every process and container that up started for URL and removes its data dir and volumes. Keeps the evidence dir. --dry-run lists what it would do.',
    flags: ['dry-run'],
  },
  reset: {
    usage: 'control-oct.ts reset [--url URL]',
    summary:
      "Deletes every user of the instance, and with them every entry, goal and key, with the API's db:reset script. Setup for the first-account flow.",
  },
  seed: {
    usage: 'control-oct.ts seed food-entry --body JSON [--url URL]',
    summary:
      "Inserts a food entry straight into the database with seedFoodEntry, skipping the API's validation, to set up data the app no longer accepts, such as a fractional quantity. JSON takes name, servingSize, quantity, calories and optional nutrients per serving, loggedAt (ISO, now when left out) and username (the seed user when left out).",
    flags: ['body'],
  },
  login: {
    usage: 'control-oct.ts login [--username U] [--password P] [--url URL]',
    summary:
      'Clears the cookies and logs in through the /login form, as the seed user by default. Ends on the home page.',
    flags: ['username', 'password'],
  },
  goto: {
    usage: 'control-oct.ts goto <path> [--url URL]',
    summary:
      'Opens a path of the web app, such as /settings, and waits until the network is quiet. Fails when it lands on /login without a session.',
  },
  snapshot: {
    usage: 'control-oct.ts snapshot [--url URL]',
    summary:
      "Prints the page's URL, title, time zone, locale and accessibility tree, one line per node, as role and accessible name.",
  },
  click: {
    usage: 'control-oct.ts click <role> <name> [--nth I] [--url URL]',
    summary:
      'Clicks the one element with this ARIA role and accessible name: an exact name first, else the one name that contains it. Lists candidates when none or several match. --nth I clicks the I-th of several matches, from 0 in page order.',
    flags: ['nth'],
  },
  type: {
    usage: 'control-oct.ts type <role> <name> <text> [--nth I] [--url URL]',
    summary:
      "Replaces the value of the field with this role and name with text, like Playwright's fill. Finds the field the way click does, --nth included.",
    flags: ['nth'],
  },
  press: {
    usage: 'control-oct.ts press <key> [--url URL]',
    summary:
      'Presses a key on the focused element, by Playwright key name: Enter, Escape, Tab, ArrowDown, Control+A.',
  },
  screenshot: {
    usage: 'control-oct.ts screenshot [path] [--mobile] [--url URL]',
    summary:
      'Saves a PNG of the viewport, by default as <timestamp>.png in the evidence dir. A relative path is relative to the evidence dir. --mobile shoots it at the phone size of the web tests, 390x844 at 3x with touch, then restores the page.',
    flags: ['mobile'],
  },
  api: {
    usage: 'control-oct.ts api <METHOD> <path> [--body JSON] [--url URL]',
    summary:
      "Calls the API with the browser's session token, as the user login logged in, and prints the status and the parsed body. Exits 0 whatever the status.",
    flags: ['body'],
  },
  publish: {
    usage: 'control-oct.ts publish --pr N [--url URL]',
    summary:
      'Publishes completed verification on HEAD and supplemental captures to evidence/pr-N and links them on the PR. Run pnpm verify first, using the same URL.',
    flags: ['pr'],
  },
}

export const isCommandName = (value: string): value is CommandName => Object.hasOwn(COMMANDS, value)

export const isRecorded = (command: CommandName): command is RecordedCommand =>
  command !== 'up' && command !== 'down' && command !== 'publish'

export class Failure extends Error {
  next: string
  details: Record<string, unknown>

  constructor(message: string, next: string, details: Record<string, unknown> = {}) {
    super(message)
    this.next = next
    this.details = details
  }
}

export const instanceAt = (webPort: number): Instance => {
  const port = (name: keyof Ports) => webPort + PORT_OFFSETS[name]
  const dataDir = join(tmpdir(), `oct-verify-${webPort}`)
  return {
    webPort,
    project: `oct-verify-${webPort}`,
    ports: { web: port('web'), api: port('api'), cdp: port('cdp') },
    urls: {
      web: `http://localhost:${port('web')}`,
      api: `http://localhost:${port('api')}`,
      cdp: `http://127.0.0.1:${port('cdp')}`,
    },
    dataDir,
    stateFile: join(dataDir, 'state.json'),
    evidenceDir: join(tmpdir(), `oct-verify-${webPort}-evidence`),
  }
}

export const parseInstance = (value: string): Instance => {
  const bad = (why: string) =>
    new Failure(
      `the app URL "${value}" ${why}`,
      `Pass --url or set OCT_URL to http://localhost:<port>, a port from ${MIN_PORT} to ${MAX_PORT}; the default is ${DEFAULT_URL}`,
    )
  let url
  try {
    url = new URL(value)
  } catch {
    throw bad('is not a URL')
  }
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(url.hostname)) {
    throw bad('is not on http://localhost')
  }
  if (url.pathname !== '/' || url.search !== '' || url.hash !== '') throw bad('has a path')
  const webPort = Number(url.port)
  if (url.port === '' || webPort < MIN_PORT || webPort > MAX_PORT) {
    throw bad(`needs a port from ${MIN_PORT} to ${MAX_PORT}`)
  }
  return instanceAt(webPort)
}

export const newState = (
  instance: Instance,
  {
    app,
    repo,
    source,
    seedUser,
    processes,
  }: Pick<State, 'app' | 'repo' | 'source' | 'seedUser' | 'processes'>,
): State => ({
  app,
  repo,
  source,
  dataDir: instance.dataDir,
  evidenceDir: instance.evidenceDir,
  webUrl: instance.urls.web,
  apiUrl: instance.urls.api,
  cdpUrl: instance.urls.cdp,
  seedUser,
  startedAt: new Date().toISOString(),
  processes,
})

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

export const field = (value: unknown, key: string): unknown =>
  isObject(value) ? value[key] : undefined

const invalid = (): never => {
  throw new TypeError('invalid shape')
}
const object = (value: unknown) => (isObject(value) ? value : invalid())
const string = (value: unknown) => (typeof value === 'string' ? value : invalid())
const integer = (value: unknown) =>
  typeof value === 'number' && Number.isInteger(value) ? value : invalid()
const boolean = (value: unknown) => (typeof value === 'boolean' ? value : invalid())
const strings = (value: unknown) => (Array.isArray(value) ? value.map(string) : invalid())

const app = (value: unknown) => APPS.find((a) => a === value) ?? invalid()

const source = (value: unknown): Source => {
  const { commit, clean } = object(value)
  return { commit: string(commit), clean: boolean(clean) }
}

const recordedCommand = (value: unknown): RecordedCommand => {
  const command = string(value)
  return isCommandName(command) && isRecorded(command) ? command : invalid()
}

const processRecord = (value: unknown): ProcessRecord | undefined => {
  if (value === undefined) return undefined
  const { sid, startTime, port, log } = object(value)
  return {
    sid: integer(sid),
    startTime: startTime === undefined ? undefined : string(startTime),
    port: integer(port),
    log: string(log),
  }
}

export const parseState = (text: string): State | undefined => {
  try {
    const {
      app: kind,
      repo,
      source: from,
      dataDir,
      evidenceDir,
      webUrl,
      apiUrl,
      cdpUrl,
      seedUser,
      startedAt,
      processes,
      jobs,
    } = object(JSON.parse(text))
    const { username, password } = object(seedUser)
    const { api, web, browser } = object(processes)
    const records = {
      api: processRecord(api),
      web: processRecord(web),
      browser: processRecord(browser),
    }
    return {
      app: app(kind),
      repo: string(repo),
      source: source(from),
      dataDir: string(dataDir),
      evidenceDir: string(evidenceDir),
      webUrl: string(webUrl),
      apiUrl: string(apiUrl),
      cdpUrl: string(cdpUrl),
      seedUser: { username: string(username), password: string(password) },
      startedAt: string(startedAt),
      jobs: Object.fromEntries(
        Object.entries(object(jobs ?? {})).map(([name, value]) => {
          const { sid, startTime } = object(value)
          return [
            name,
            {
              sid: integer(sid),
              startTime: startTime === undefined ? undefined : string(startTime),
            },
          ]
        }),
      ),
      processes: Object.fromEntries(Object.entries(records).filter(([, r]) => r !== undefined)),
    }
  } catch {
    return undefined
  }
}

export const parseEntry = (text: string): Entry | undefined => {
  try {
    const {
      at,
      run,
      source: from,
      app: kind,
      startedAt,
      command,
      argv,
      ok,
      result,
    } = object(JSON.parse(text))
    return {
      at: string(at),
      ...(typeof run === 'string' && /^[0-9a-f-]{36}$/.test(run) ? { run } : {}),
      source: source(from),
      app: app(kind),
      startedAt: string(startedAt),
      command: recordedCommand(command),
      argv: strings(argv),
      ok: boolean(ok),
      result,
    }
  } catch {
    return undefined
  }
}

export const readState = (instance: Instance): Promise<State | undefined> =>
  readFile(instance.stateFile, 'utf8').then(parseState, () => undefined)

export const writeState = (state: State): void => {
  const stateFile = join(state.dataDir, 'state.json')
  writeFileSync(`${stateFile}.tmp`, JSON.stringify(state, null, 2), { mode: 0o600 })
  renameSync(`${stateFile}.tmp`, stateFile)
}

const usage = (command: CommandName) => `See ${COMMANDS[command].usage}`

const parseNth = (command: CommandName, value: string | undefined): number | undefined => {
  if (value === undefined) return undefined
  const nth = Number(value)
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(nth)) {
    throw new Failure(`--nth must be an integer from 0, got "${value}"`, usage(command))
  }
  return nth
}

const parseTarget = (
  command: CommandName,
  role: string,
  name: string,
  nth: string | undefined,
): Target => {
  if (!isAriaRole(role)) {
    throw new Failure(
      `"${role}" is not an ARIA role`,
      'Run snapshot: each line starts with a role, such as button, textbox, link, heading or dialog',
    )
  }
  if (name === '') throw new Failure(`${command} needs a non-empty <name>`, usage(command))
  return { role, name, nth: parseNth(command, nth) }
}

const parsePath = (command: CommandName, path: string): string => {
  if (!path.startsWith('/') || path.startsWith('//')) {
    throw new Failure(`<path> must start with one /, got "${path}"`, usage(command))
  }
  return path
}

const parseMethod = (value: string): Method => {
  const method = METHODS.find((m) => m === value.toUpperCase())
  if (method === undefined) {
    throw new Failure(`unknown method "${value}"`, `Use one of: ${METHODS.join(', ')}`)
  }
  return method
}

const parseBody = (value: string | undefined): unknown => {
  if (value === undefined) return undefined
  try {
    return JSON.parse(value)
  } catch (error) {
    throw new Failure(
      `--body is not JSON: ${error instanceof Error ? error.message : String(error)}`,
      `Quote it for the shell, e.g. --body '{"amount": 8}'`,
    )
  }
}

const parseScreenshotPath = (path: string | undefined): string | undefined => {
  if (path !== undefined && !path.endsWith('.png')) {
    throw new Failure(`[path] must end in .png, got "${path}"`, usage('screenshot'))
  }
  return path
}

const parsePr = (value: string | undefined): number => {
  if (value === undefined || !/^[1-9]\d*$/.test(value)) {
    throw new Failure(
      `--pr must be a PR number, got ${value === undefined ? 'none' : `"${value}"`}`,
      usage('publish'),
    )
  }
  return Number(value)
}

export const parseRequest = (command: CommandName, args: string[]): Request | undefined => {
  let parsed
  try {
    parsed = parseArgs({ args, options: FLAGS, allowPositionals: true })
  } catch (error) {
    throw new Failure(error instanceof Error ? error.message : String(error), usage(command))
  }
  const { values, positionals } = parsed
  if (values.help) return undefined
  const allowed = new Set<string>(['url', 'help', ...(COMMANDS[command].flags ?? [])])
  const foreign = Object.keys(values).filter((flag) => !allowed.has(flag))
  if (foreign.length > 0) {
    throw new Failure(`${command} does not take --${foreign.join(', --')}`, usage(command))
  }
  const instance = parseInstance(values.url ?? process.env['OCT_URL'] ?? DEFAULT_URL)
  const wrongArity = () =>
    new Failure(`wrong arguments: ${JSON.stringify(positionals)}`, usage(command))
  const [first, second, third, ...extra] = positionals
  const none = first === undefined
  switch (command) {
    case 'up':
      if (!none) throw wrongArity()
      return { instance, command, docker: values.docker === true }
    case 'doctor':
    case 'reset':
    case 'snapshot':
      if (!none) throw wrongArity()
      return { instance, command }
    case 'down':
      if (!none) throw wrongArity()
      return { instance, command, dryRun: values['dry-run'] === true }
    case 'seed': {
      if (first !== 'food-entry' || second !== undefined) throw wrongArity()
      const entry = parseBody(values.body)
      if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
        throw new Failure('--body must be a JSON object', usage(command))
      }
      return { instance, command, entry: entry as Record<string, unknown> }
    }
    case 'login':
      if (!none) throw wrongArity()
      return { instance, command, username: values.username, password: values.password }
    case 'goto':
      if (first === undefined || second !== undefined) throw wrongArity()
      return { instance, command, path: parsePath(command, first) }
    case 'click':
      if (first === undefined || second === undefined || third !== undefined) throw wrongArity()
      return { instance, command, target: parseTarget(command, first, second, values.nth) }
    case 'type':
      if (first === undefined || second === undefined || third === undefined || extra.length > 0) {
        throw wrongArity()
      }
      return {
        instance,
        command,
        target: parseTarget(command, first, second, values.nth),
        text: third,
      }
    case 'press':
      if (first === undefined || second !== undefined) throw wrongArity()
      return { instance, command, key: first }
    case 'screenshot':
      if (second !== undefined) throw wrongArity()
      return {
        instance,
        command,
        path: parseScreenshotPath(first),
        mobile: values.mobile === true,
      }
    case 'api':
      if (first === undefined || second === undefined || third !== undefined) throw wrongArity()
      return {
        instance,
        command,
        method: parseMethod(first),
        path: parsePath(command, second),
        body: parseBody(values.body),
      }
    case 'publish':
      if (!none) throw wrongArity()
      return { instance, command, pr: parsePr(values.pr) }
  }
}
