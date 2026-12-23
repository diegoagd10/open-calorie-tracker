'use server'

import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import { database } from '../../_shared/_lib/database'
import { ownerId } from '../../_shared/_lib/owner-id'
import { oauthConsent, oauthRefreshToken } from '../../_shared/_lib/schema'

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
