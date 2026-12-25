'use server'

import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import { database } from '../../_shared/_lib/database'
import { ownerId } from '../../_shared/_lib/owner-id'
import { AREAS, isAreaOf } from '../../_shared/_lib/outside-scopes'
import { oauthConsent, oauthRefreshToken } from '../../_shared/_lib/schema'
import { findConnectedApps } from './connected-apps'

export async function disconnectApp(id: string): Promise<void> {
  const userId = await ownerId()
  const clientId = z.string().parse(id)
  const db = await database()
  await db.batch([
    db
      .delete(oauthConsent)
      .where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId))),
    db
      .delete(oauthRefreshToken)
      .where(and(eq(oauthRefreshToken.userId, userId), eq(oauthRefreshToken.clientId, clientId))),
  ])
}

export async function allowAreas(id: string, areas: string[]): Promise<void> {
  const userId = await ownerId()
  const allowed = z.enum(AREAS).array().parse(areas)
  const app = (await findConnectedApps(userId)).find((one) => one.id === id)
  if (!app) throw new Error('This app is not connected')
  const scopes = app.granted.filter(
    (scope) =>
      allowed.some((area) => isAreaOf(area, scope)) || !AREAS.some((area) => isAreaOf(area, scope)),
  )
  const db = await database()
  await db
    .update(oauthConsent)
    .set({ scopes, updatedAt: new Date() })
    .where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, id)))
}
