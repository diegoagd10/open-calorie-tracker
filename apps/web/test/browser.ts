import type {
  Browser,
  BrowserContextOptions,
  Locator,
  Page,
  Request,
  Response,
  Route,
} from 'playwright'

export const TIME_ZONE = 'America/New_York'

export const openPage = async (browser: Browser, options: BrowserContextOptions = {}) => {
  const context = await browser.newContext({ timezoneId: TIME_ZONE, locale: 'en-US', ...options })
  const page = await context.newPage()
  page.setDefaultTimeout(5_000)
  return { context, page }
}

export const MOBILE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
}

// oxlint-disable-next-line local/no-comments
// Next.js renders <next-route-announcer> with its own role="alert", so a query on the page matches
// that announcer as well as the alert under test.
export const alertIn = (scope: Page | Locator) => scope.getByRole('alert')

export const textOf = async (locator: Locator) =>
  (await locator.innerText()).replaceAll(/\s+/g, ' ').trim()

export const descriptionOf = (field: Locator) =>
  field.evaluate((element) =>
    (element.getAttribute('aria-describedby') ?? '')
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent?.trim() ?? '')
      .join(' ')
      .trim(),
  )

export const eventually = { timeout: 5_000, interval: 100 }

export const box = async (locator: Locator) => {
  const bounds = await locator.boundingBox()
  if (bounds === null) throw new Error('The element is hidden')
  return bounds
}

export const sameRow = async (a: Locator, b: Locator) => {
  const first = await box(a)
  const second = await box(b)
  return second.y < first.y + first.height && second.y + second.height > first.y
}

export const isHidden = (locator: Locator) => async () => !(await locator.isVisible())

export const holdRequests = async (page: Page, pattern: string, method?: string) => {
  let release = () => {}
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(pattern, async (route) => {
    if (method === undefined || route.request().method() === method) await released
    await route.continue()
  })
  return release
}

export const isServerAction = (request: Request) =>
  request.method() === 'POST' && request.headers()['next-action'] !== undefined

export const actionArguments = (request: Request) =>
  JSON.parse(request.postData() ?? '[]') as unknown[]

type ActionFilter = (args: unknown[]) => boolean

export const routeActions = async (
  page: Page,
  handle: (route: Route, args: unknown[]) => Promise<unknown>,
  { times = Infinity, only = () => true }: { times?: number; only?: ActionFilter } = {},
) => {
  let left = times
  const handler = async (route: Route) => {
    if (left <= 0 || !isServerAction(route.request())) return route.fallback()
    const args = actionArguments(route.request())
    if (!only(args)) return route.fallback()
    left -= 1
    return handle(route, args)
  }
  await page.route('**/*', handler)
  return () => page.unroute('**/*', handler)
}

export const holdActions = async (page: Page, only?: ActionFilter) => {
  let release = () => {}
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  await routeActions(
    page,
    async (route) => {
      await released
      await route.continue()
    },
    only === undefined ? {} : { only },
  )
  return release
}

export const parseActionResult = (text: string): unknown => {
  const row = text.split('\n').find((line) => line.startsWith('1:'))
  if (row === undefined) throw new Error(`No action result in ${text}`)
  return JSON.parse(row.slice(2)) as unknown
}

export const actionResult = async (response: Response) => parseActionResult(await response.text())
