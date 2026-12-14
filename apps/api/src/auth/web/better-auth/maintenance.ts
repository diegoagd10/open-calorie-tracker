import type { Database } from '../../../db/database.js'
import { webMaintenance } from './client.js'

export const seedNativeUser = async (
  database: Database,
  secret: string,
  username: string,
  value: string,
) => {
  try {
    const { adapter, password } = await webMaintenance(database, secret)
    const hash = await password.hash(value)
    await adapter.transaction(async (tx) => {
      const now = new Date()
      const owner = await tx.findOne<{ id: string }>({
        model: 'user',
        where: [{ field: 'username', value: username }],
      })
      if (owner) {
        const updated = await tx.update({
          model: 'account',
          where: [
            { field: 'userId', value: owner.id },
            { field: 'providerId', value: 'credential' },
          ],
          update: { password: hash, updatedAt: now },
        })
        if (!updated) throw new Error('No credential account')
        return
      }

      const timestamps = { createdAt: now, updatedAt: now }
      const data = {
        name: username,
        username,
        displayUsername: username,
        email: `seed-${username}@oct.invalid`,
        emailVerified: false,
        ...timestamps,
      }
      const created = await tx.create<typeof data, { id: string }>({ model: 'user', data })
      await tx.create({
        model: 'account',
        data: {
          accountId: created.id,
          userId: created.id,
          providerId: 'credential',
          password: hash,
          ...timestamps,
        },
      })
    })
  } catch {
    throw new Error('Unable to seed a web account')
  }
}

export const resetNativeUsers = async (database: Database, secret: string) => {
  const { adapter } = await webMaintenance(database, secret)
  await adapter.deleteMany({ model: 'user', where: [] })
}
