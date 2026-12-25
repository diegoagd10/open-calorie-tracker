'use server'

import { and, eq, exists, ne } from 'drizzle-orm'
import { alias } from 'drizzle-orm/sqlite-core'
import { z } from 'zod'
import { database } from '../../_shared/_lib/database'
import { ownerId } from '../../_shared/_lib/owner-id'
import { passkey } from '../../_shared/_lib/schema'

export async function deletePasskey(id: string): Promise<'deleted' | 'only passkey'> {
  const userId = await ownerId()
  const passkeyId = z.string().parse(id)
  const db = await database()
  const another = alias(passkey, 'another')
  await db.delete(passkey).where(
    and(
      eq(passkey.userId, userId),
      eq(passkey.id, passkeyId),
      exists(
        db
          .select({ id: another.id })
          .from(another)
          .where(and(eq(another.userId, userId), ne(another.id, passkeyId))),
      ),
    ),
  )
  const kept = await db
    .select({ id: passkey.id })
    .from(passkey)
    .where(and(eq(passkey.userId, userId), eq(passkey.id, passkeyId)))
  return kept.length > 0 ? 'only passkey' : 'deleted'
}
