import {
  type IncomingMessage,
  type Server,
  type ServerResponse,
  createServer,
  request,
} from 'node:http'

export type Fault = { status: number; body?: string } | { delayMs: number } | 'connection-reset'

type Failure = { fault: Fault; scope: 'session' | 'resource' }

const EVERYONE = Symbol('everyone')

const readBody = async (stream: IncomingMessage) => {
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks)
}

const usernameIn = (body: Buffer): string | undefined => {
  try {
    const { username } = JSON.parse(body.toString()) as { username?: unknown }
    return typeof username === 'string' ? username : undefined
  } catch {
    return undefined
  }
}

export const startFaultProxy = async (port: number, targetUrl: string): Promise<Server> => {
  const target = new URL(targetUrl)
  const faults = new Map<string | typeof EVERYONE, Failure>()
  const requests = new Map<string, { request: string; body: string }[]>()
  const tokenOwners = new Map<string, string>()

  const handleControl = async (req: IncomingMessage, res: ServerResponse) => {
    const match = /^\/__(faults|requests|bodies)(?:\/(.+))?$/.exec(req.url ?? '')
    if (match === null) return false
    const [, kind, encodedUser] = match
    const user = encodedUser === undefined ? EVERYONE : decodeURIComponent(encodedUser)

    if (kind === 'faults') {
      if (req.method === 'PUT')
        faults.set(user, JSON.parse((await readBody(req)).toString()) as Failure)
      else faults.delete(user)
      res.writeHead(204).end()
    } else {
      if (typeof user !== 'string') {
        res.writeHead(404).end()
        return true
      }
      if (req.method === 'DELETE') requests.delete(user)
      const received = requests.get(user) ?? []
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(kind === 'bodies' ? received : received.map(({ request }) => request)))
    }
    return true
  }

  const ownerOf = (req: IncomingMessage, body: Buffer) => {
    const authorization = req.headers.authorization
    if (authorization?.startsWith('Bearer ')) return tokenOwners.get(authorization.slice(7))
    return usernameIn(body)
  }

  const respond = async (req: IncomingMessage, res: ServerResponse) => {
    if (await handleControl(req, res)) return

    const body = await readBody(req)
    const user = ownerOf(req, body)
    if (user !== undefined)
      requests.set(user, [
        ...(requests.get(user) ?? []),
        { request: `${req.method} ${req.url}`, body: body.toString() },
      ])
    const failure = (user === undefined ? undefined : faults.get(user)) ?? faults.get(EVERYONE)
    const scope = req.url === '/v1/session' ? 'session' : 'resource'
    const fault = failure?.scope === scope ? failure.fault : undefined

    if (fault === 'connection-reset') {
      req.socket.destroy()
      return
    }
    if (fault !== undefined && 'status' in fault) {
      res.writeHead(fault.status, { 'Content-Type': 'application/json' })
      res.end(fault.body ?? JSON.stringify({ message: 'Injected failure' }))
      return
    }

    const forward = () => {
      const upstream = request(
        {
          hostname: target.hostname,
          port: target.port,
          path: req.url,
          method: req.method,
          headers: req.headers,
        },
        (upstreamRes) => {
          const isLogin = req.method === 'POST' && req.url === '/v1/login'
          if (!isLogin || upstreamRes.statusCode !== 200 || user === undefined) {
            res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers)
            upstreamRes.pipe(res)
            return
          }
          void readBody(upstreamRes).then((responseBody) => {
            const { accessToken } = JSON.parse(responseBody.toString()) as { accessToken: string }
            tokenOwners.set(accessToken, user)
            res.writeHead(200, upstreamRes.headers).end(responseBody)
          })
        },
      )
      upstream.on('error', () => res.writeHead(502).end())
      upstream.end(body)
    }

    if (fault !== undefined && 'delayMs' in fault) setTimeout(forward, fault.delayMs)
    else forward()
  }

  const server = createServer((req, res) => void respond(req, res))
  await new Promise<void>((resolve) => server.listen(port, resolve))
  return server
}

const controlUrl = (proxyUrl: string, kind: 'faults' | 'requests' | 'bodies', user?: string) =>
  `${proxyUrl}/__${kind}${user === undefined ? '' : `/${encodeURIComponent(user)}`}`

export const injectFault = (
  proxyUrl: string,
  fault: Fault,
  user?: string,
  scope: Failure['scope'] = 'resource',
) =>
  fetch(controlUrl(proxyUrl, 'faults', user), {
    method: 'PUT',
    body: JSON.stringify({ fault, scope }),
  })

export const clearFault = (proxyUrl: string, user?: string) =>
  fetch(controlUrl(proxyUrl, 'faults', user), { method: 'DELETE' })

export const receivedRequests = async (proxyUrl: string, user: string) =>
  (await (await fetch(controlUrl(proxyUrl, 'requests', user))).json()) as string[]

export const receivedBodies = async (proxyUrl: string, user: string, request: string) =>
  (
    (await (await fetch(controlUrl(proxyUrl, 'bodies', user))).json()) as {
      request: string
      body: string
    }[]
  )
    .filter((received) => received.request === request)
    .map(({ body }) => JSON.parse(body) as unknown)

export const clearReceivedRequests = (proxyUrl: string, user: string) =>
  fetch(controlUrl(proxyUrl, 'requests', user), { method: 'DELETE' })
