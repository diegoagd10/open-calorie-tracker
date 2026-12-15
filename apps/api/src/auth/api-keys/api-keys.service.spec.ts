import { createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { UnauthorizedException } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { expect, it } from 'vite-plus/test'
import { TEST_ENV, userIdOf } from '../../../test/app.js'
import { ConfigModule } from '../../config/config.module.js'
import { AppConfig } from '../../config/config.js'
import { Database } from '../../db/database.js'
import { DbModule } from '../../db/db.module.js'
import { seedApiKey, seedUser } from '../../db/seed.js'
import { AuthModule } from '../auth.module.js'
import { ApiKeysService } from './api-keys.service.js'

it('lets an AuthModule consumer read an encrypted key and identify its owner until expiry', async () => {
  const consumer = await Test.createTestingModule({
    imports: [ConfigModule, DbModule, AuthModule],
    providers: [{ provide: 'keys', useExisting: ApiKeysService }],
  })
    .overrideProvider(AppConfig)
    .useValue(AppConfig.fromEnv(TEST_ENV))
    .compile()
  try {
    const keys = consumer.get<ApiKeysService>('keys')
    const database = consumer.get(Database)
    for (const username of ['ana', 'ben']) {
      await seedUser(database, { username, password: 'test-password' })
    }
    const owner = await userIdOf(database, 'ben')
    const createdAt = new Date('2026-06-01T00:00:00Z')
    const seeded = await seedApiKey(
      database,
      { username: 'ben', name: 'Diary', expiresIn: '30d', createdAt },
      TEST_ENV.API_KEY_SECRET,
    )

    expect(await keys.list(await userIdOf(database, 'ana'))).toEqual([])
    expect((await keys.list(owner))[0]?.key === seeded.key).toBe(true)
    const wrongSecret = new ApiKeysService(database, 'another-secret')
    await expect(wrongSecret.list(owner)).rejects.toThrow()

    const scoped = await keys.create(owner, {
      name: 'Water',
      expiresIn: 'never',
      operations: ['log_water'],
    })
    const oldServerRecognizes = async (key: string) => {
      const hash = createHash('sha256').update(key).digest('hex')
      const [row] = await database.db.all<{ id: number }>(
        sql`SELECT id FROM api_keys WHERE key_hash=${hash}`,
      )
      return row?.id
    }
    expect(await oldServerRecognizes(seeded.key)).toBe(seeded.id)
    expect(await oldServerRecognizes(scoped.key)).toBeUndefined()
    expect(await keys.registerUse(scoped.key, 'mcp')).toEqual({
      kind: 'api-key',
      userId: owner,
      keyId: scoped.id,
      scopes: [],
      operations: ['log_water'],
    })

    const lastUse = new Date('2026-06-30T23:59:59.999Z')
    expect(await keys.registerUse(seeded.key, 'exchange', lastUse)).toMatchObject({ userId: owner })
    await expect(
      keys.registerUse(seeded.key, 'exchange', new Date('2026-07-01T00:00:00Z')),
    ).rejects.toThrow(UnauthorizedException)
    expect(await keys.list(owner)).toContainEqual(
      expect.objectContaining({ id: seeded.id, lastUsedAt: lastUse.toISOString() }),
    )
  } finally {
    await consumer.close()
  }
})
