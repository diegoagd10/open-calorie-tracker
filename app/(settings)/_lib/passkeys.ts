import { asc, eq } from 'drizzle-orm'
import { database } from '../../_shared/_lib/database'
import { passkey } from '../../_shared/_lib/schema'
import type { SavedPasskey } from './saved-passkey.model'

const KEPT_BY = new Map([
  ['fbfc3007-154e-4ecc-8c0b-6e020557d7bd', 'iCloud Keychain'],
  ['ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4', 'Google Password Manager'],
  ['08987058-cadc-4b81-b6e1-30de50dcbe96', 'Windows Hello'],
  ['bada5566-a7aa-401f-bd96-45619a55120d', '1Password'],
  ['d548826e-79b4-db40-a3d8-11116f7e8349', 'Bitwarden'],
])

export const findPasskeys = async (userId: string): Promise<SavedPasskey[]> => {
  const db = await database()
  const rows = await db
    .select({
      id: passkey.id,
      name: passkey.name,
      keeper: passkey.aaguid,
      createdAt: passkey.createdAt,
    })
    .from(passkey)
    .where(eq(passkey.userId, userId))
    .orderBy(asc(passkey.createdAt))
  return rows.map(({ id, name, keeper, createdAt }) => ({
    id,
    name: name ?? KEPT_BY.get(keeper ?? '') ?? 'Passkey',
    createdAt: createdAt ?? undefined,
  }))
}
