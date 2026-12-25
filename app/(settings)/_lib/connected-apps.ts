import { asc, eq } from 'drizzle-orm'
import { database } from '../../_shared/_lib/database'
import { SCOPES } from '../../_shared/_lib/outside-scopes'
import { oauthClient, oauthConsent, oauthRefreshToken } from '../../_shared/_lib/schema'
import type { ConnectedApp } from './connected-app.model'

const KNOWN_SCOPES = [...SCOPES, 'offline_access']

export const findConnectedApps = async (userId: string): Promise<ConnectedApp[]> => {
  const db = await database()
  const [rows, tokens] = await db.batch([
    db
      .select({ id: oauthClient.clientId, name: oauthClient.name, scopes: oauthConsent.scopes })
      .from(oauthConsent)
      .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
      .where(eq(oauthConsent.userId, userId))
      .orderBy(asc(oauthConsent.createdAt)),
    db
      .select({ id: oauthRefreshToken.clientId, scopes: oauthRefreshToken.scopes })
      .from(oauthRefreshToken)
      .where(eq(oauthRefreshToken.userId, userId))
      .orderBy(asc(oauthRefreshToken.createdAt)),
  ])
  return rows.map(({ id, name, scopes }) => {
    const asked = tokens.findLast((token) => token.id === id)
    return {
      id,
      name: name ?? id,
      scopes: KNOWN_SCOPES.filter((scope) => scopes.includes(scope)),
      granted: KNOWN_SCOPES.filter(
        (scope) => scopes.includes(scope) || asked?.scopes.includes(scope),
      ),
    }
  })
}
