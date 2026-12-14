import type { NestExpressApplication } from '@nestjs/platform-express'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { Request, Response, NextFunction } from 'express'
import { OAuthAccess } from '../auth/oauth/access.js'
import { OAuthRateLimit } from '../auth/oauth/http/rate-limit.js'
import { resourceChallenge } from '../auth/policy/delegated.js'
import { AppConfig } from '../config/config.js'
import { DailyLogService } from '../daily-log/daily-log.service.js'
import { FoodEntriesService } from '../food-entries/food-entries.service.js'
import { delegatedServer } from './delegated.js'

const bodyLimit = 64 * 1024
const readBody = async (req: Request) => {
  const chunks: Buffer[] = []
  let total = 0
  try {
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      if (!Buffer.isBuffer(chunk)) return { error: 400 }
      total += chunk.length
      if (total > bodyLimit) {
        req.resume()
        return { error: 413 }
      }
      chunks.push(chunk)
    }
    const body: unknown = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)),
    )
    return { body }
  } catch {
    return { error: 400 }
  }
}

export const mountDelegatedMcp = (app: NestExpressApplication) => {
  const config = app.get(AppConfig).oauth
  if (!config) return
  const access = app.get(OAuthAccess)
  const dailyLog = app.get(DailyLogService)
  const foodEntries = app.get(FoodEntriesService)
  const peers = new OAuthRateLimit(120)
  const clients = new OAuthRateLimit(600)
  const challenge = resourceChallenge(
    config.origin,
    config.mode === 'append' ? ['meals:read', 'meals:append'] : ['meals:read'],
  )
  app.use(async (req: Request, res: Response, next: NextFunction) => {
    if (req.path !== '/mcp') return next()
    res.set('Cache-Control', 'no-store')
    if (req.method !== 'POST') return res.set('Allow', 'POST').status(405).end()
    if (!peers.allow(req.ip ?? '')) return res.status(429).end()
    if (req.headers.origin !== undefined && req.headers.origin !== config.origin)
      return res.status(403).end()
    const unauthorized = () => res.set('WWW-Authenticate', challenge).status(401).end()
    const credentials = req.headersDistinct['authorization']
    if (credentials?.length !== 1) return unauthorized()
    const token = /^Bearer ([^\s,]+)$/i.exec(credentials[0] ?? '')?.[1]
    if (!token) return unauthorized()
    try {
      const actor = await access.resolve(token)
      if (actor === null) return unauthorized()
      if (!clients.allow(actor.clientId)) return res.status(429).end()
      if (!actor.permissions.includes('meals:read'))
        return res
          .set('WWW-Authenticate', challenge + ', error="insufficient_scope"')
          .status(403)
          .end()
      if (!req.is('application/json') || req.headers['content-encoding'])
        return res.status(415).end()
      const parsed = await readBody(req)
      if (parsed.error) return res.status(parsed.error).end()
      const server = delegatedServer(actor, config, dailyLog, foodEntries)
      const transport = new StreamableHTTPServerTransport({ enableJsonResponse: true })
      res.on('close', () => {
        void server.close()
      })
      await server.connect(transport)
      await transport.handleRequest(req, res, parsed.body)
      return
    } catch {
      if (!res.headersSent) res.status(503)
      res.end()
      return
    }
  })
}
