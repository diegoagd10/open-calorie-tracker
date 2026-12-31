import { requireMcpAuth } from '@better-auth/mcp'
import { and, eq } from 'drizzle-orm'
import { auth } from '../../_shared/_lib/auth'
import { database } from '../../_shared/_lib/database'
import type { OutsideAccess } from '../../_shared/_lib/outside-access.model'
import { appName, mcpUrl } from '../../_shared/_lib/outside-apps'
import { SCOPES } from '../../_shared/_lib/outside-scopes'
import { oauthConsent } from '../../_shared/_lib/schema'
import type { TokenClaims } from './token-claims.model'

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
      return (
        (appName(azp) !== undefined || !URL.canParse(azp)) &&
        allowed &&
        iat >= Math.floor(allowed.createdAt.getTime() / 1000)
      )
        ? answer(verified, {
            userId,
            clientId: azp,
            scopes: SCOPES.filter(
              (name) => scope.split(' ').includes(name) && allowed.scopes.includes(name),
            ),
          })
        : guarded(new Request(resource, { method: 'POST' }))
    },
    { resource },
  )
  return guarded(request)
}
