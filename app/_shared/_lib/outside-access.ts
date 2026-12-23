import { requireMcpAuth } from '@better-auth/mcp'
import * as Sentry from '@sentry/nextjs'
import { and, eq } from 'drizzle-orm'
import { auth } from './auth'
import { database } from './database'
import { GENERIC_ERROR_MESSAGE } from './messages'
import type { OutsideAccess, TokenClaims, ToolAnswer } from './outside-access.model'
import { SCOPES, mcpUrl } from './outside-apps'
import { oauthConsent } from './schema'

export const withOutsideAccess = async (
  request: Request,
  answer: (request: Request, access: OutsideAccess) => Promise<Response>,
): Promise<Response> => {
  const resource = mcpUrl()
  if (!resource) return new Response(null, { status: 404 })
  const guarded: (request: Request) => Promise<Response> = requireMcpAuth(
    await auth(),
    async (verified, { sub: userId = '', azp = '', scope = '', iat = 0 }: TokenClaims) => {
      const db = await database()
      const [allowed] = await db
        .select({ scopes: oauthConsent.scopes, createdAt: oauthConsent.createdAt })
        .from(oauthConsent)
        .where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, azp)))
        .limit(1)
      return allowed && iat >= Math.floor(allowed.createdAt.getTime() / 1000)
        ? answer(verified, {
            userId,
            scopes: scope.split(' ').filter((name) => allowed.scopes.includes(name)),
          })
        : guarded(new Request(resource, { method: 'POST' }))
    },
    { resource, challengeScopes: SCOPES },
  )
  return guarded(request)
}

export const answerTool = async (
  run: () => Promise<string | undefined>,
  missing: string = '',
): Promise<ToolAnswer> => {
  try {
    const text = await run()
    return { content: [{ type: 'text', text: text ?? missing }], isError: text === undefined }
  } catch (error) {
    console.error(error)
    Sentry.captureException(error)
    return { content: [{ type: 'text', text: GENERIC_ERROR_MESSAGE }], isError: true }
  }
}
