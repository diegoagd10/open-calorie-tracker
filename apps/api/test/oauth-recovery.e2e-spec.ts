import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sql } from 'drizzle-orm'
import { expect, it } from 'vite-plus/test'
import { AppConfig } from '../src/config/config.js'
import { createConvertedApp } from './converted-web.js'
import { Database } from '../src/db/database.js'
import { TEST_ENV } from './app.js'

const opaque = () => randomBytes(32).toString('base64url')

it('recovers interrupted issuer cleanup on restart while OAuth is off without dropping live replay guards', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'oct-retirement-'))
  const url = 'file:' + join(dir, 'copy.sqlite')
  const sub = opaque(),
    identifier = opaque()
  const deadline = Date.now() + 300000
  try {
    const database = await Database.connect(url, TEST_ENV.OCT_WEB_SECRET)
    try {
      await database.db.batch([
        database.db.run(sql`INSERT INTO oauth_subjects(subject_hash,sub,authorization_code_id)
          VALUES(${opaque()},${sub},${identifier})`),
        database.db.run(sql`INSERT INTO issuer_user(id,name,email,emailVerified,createdAt,updatedAt)
          VALUES(${sub},'test','test@oct.invalid',0,0,0)`),
        database.db
          .run(sql`INSERT INTO issuer_session(id,token,userId,createdAt,updatedAt,expiresAt)
          VALUES(${opaque()},${opaque()},${sub},0,0,${deadline})`),
        database.db
          .run(sql`INSERT INTO issuer_verification(id,identifier,value,expiresAt,createdAt,updatedAt)
          VALUES(${opaque()},${identifier},${opaque()},${deadline},0,0)`),
        database.db.run(
          sql`INSERT INTO issuer_oauth_client_assertion(id,expiresAt) VALUES(${opaque()},${deadline})`,
        ),
      ])
    } finally {
      database.close()
    }
    const config = AppConfig.fromEnv({ ...TEST_ENV, DATABASE_URL: url, OCT_MCP_OAUTH: 'off' })
    for (let restart = 0; restart < 2; restart++) {
      const app = await createConvertedApp(config)
      try {
        const state = await app.get(Database).db.get(sql`SELECT
          (SELECT count(*) FROM issuer_user) AS subjects,
          (SELECT count(*) FROM issuer_session) AS sessions,
          (SELECT count(*) FROM issuer_verification) AS codes,
          (SELECT count(*) FROM oauth_subjects WHERE sub IS NULL AND authorization_code_id IS NULL) AS retired,
          (SELECT count(*) FROM issuer_oauth_client_assertion) AS assertions`)
        expect(state).toEqual({ subjects: 0, sessions: 0, codes: 0, retired: 1, assertions: 1 })
      } finally {
        await app.close()
      }
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
