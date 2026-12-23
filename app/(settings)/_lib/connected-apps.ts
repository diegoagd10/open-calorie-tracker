import { asc, eq } from 'drizzle-orm'
import { database } from '../../_shared/_lib/database'
import { oauthClient, oauthConsent } from '../../_shared/_lib/schema'
import type { ConnectedApp } from './connected-app.model'

export const findConnectedApps = async (userId: string): Promise<ConnectedApp[]> => {
  const db = await database()
  const rows = await db
    .select({ id: oauthClient.clientId, name: oauthClient.name, scopes: oauthConsent.scopes })
    .from(oauthConsent)
    .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
    .where(eq(oauthConsent.userId, userId))
    .orderBy(asc(oauthConsent.createdAt))
  return rows.map(({ id, name, scopes }) => ({ id, name: name ?? id, scopes }))
}
