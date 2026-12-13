import { randomBytes } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import { z } from 'zod'
import { hashPassword, verifyPassword } from '../../apps/api/dist/auth/password.js'
import { newUserSchema } from '../../packages/shared/dist/index.mjs'

const key = z.string().min(32)
const credentials = z.object({ auth: key, jwt: key, api: key })
const randomKey = () => randomBytes(32).toString('hex')

const bindingSchema = z.object({
  ownerId: z.number().int().positive(),
  username: z.string().regex(/^[a-z0-9]+$/),
  userId: z.string().min(1),
  clientId: z.string().min(1),
})

function readKeys(path: string) {
  try {
    return credentials.parse(JSON.parse(readFileSync(path, 'utf8')))
  } catch {
    throw new Error('Cannot load secrets.json. Restore the original file.')
  }
}

async function readBinding(db: DatabaseSync, material: string, redirect: string) {
  const record = db
    .prepare(`
    SELECT b.ownerId, b.username, b.userId, b.clientId, b.keyDigest
    FROM octBinding b
    JOIN users o ON o.id = b.ownerId AND o.username = b.username
    JOIN user u ON u.id = b.userId AND u.email = o.id || '@oct.invalid'
    JOIN account a ON a.id = b.accountId AND a.userId = u.id
    JOIN oauthClient c ON c.clientId = b.clientId
    WHERE a.providerId = 'oct' AND a.accountId = CAST(o.id AS TEXT)
      AND NOT coalesce(c.disabled, 0) AND NOT coalesce(c.skipConsent, 0)
      AND json_extract(c.redirectUris, '$[0]') = ? AND json_array_length(c.redirectUris) = 1
  `)
    .get(redirect)
  if (
    !record ||
    typeof record['keyDigest'] !== 'string' ||
    !(await verifyPassword(material, record['keyDigest']))
  )
    throw new Error('The owner, client, callback, or secret binding no longer matches.')
  return bindingSchema.parse(record)
}

export async function openStore(redirect: string) {
  const dir = process.env['OCT_DATA_DIR']
  if (!dir || !isAbsolute(dir))
    throw new Error('Set OCT_DATA_DIR to an absolute private directory.')
  process.umask(0o077)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const info = lstatSync(dir)
  if (!info.isDirectory() || info.uid !== process.getuid?.() || info.mode & 0o077) {
    throw new Error('OCT_DATA_DIR must be a private directory you own.')
  }
  const file = join(dir, 'tracker.db')
  const secrets = join(dir, 'secrets.json')
  for (const path of [file, secrets]) {
    const stat = lstatSync(path, { throwIfNoEntry: false })
    if (
      stat &&
      (!stat.isFile() || stat.nlink !== 1 || stat.uid !== info.uid || stat.mode & 0o077)
    ) {
      throw new Error('Use private files owned by the current user.')
    }
  }

  const existing = existsSync(file)
  const bound = existsSync(secrets)
  if (!existing && bound) throw new Error('The bound tracker database is missing.')
  const account = existing
    ? undefined
    : newUserSchema.parse({
        username: process.env['OCT_NEW_USERNAME'],
        password: process.env['OCT_NEW_PASSWORD'],
      })
  delete process.env['OCT_NEW_PASSWORD']
  const db = new DatabaseSync(file)
  const initialized = db
    .prepare(
      "SELECT 1 FROM sqlite_master WHERE type='table' AND name IN ('octBinding', 'user', 'oauthClient')",
    )
    .get()
  if (Boolean(initialized) !== bound)
    throw new Error('Recover the original database and secrets together.')
  const keys = bound
    ? readKeys(secrets)
    : credentials.parse({
        auth: randomKey(),
        jwt: randomKey(),
        api: process.env['OCT_SOURCE_API_KEY_SECRET'] ?? randomKey(),
      })
  if (
    process.env['OCT_SOURCE_API_KEY_SECRET'] &&
    process.env['OCT_SOURCE_API_KEY_SECRET'] !== keys.api
  )
    throw new Error('API key secret mismatch.')
  const material = JSON.stringify(keys)
  const binding = bound ? await readBinding(db, material, redirect) : undefined

  async function bind(ids: z.infer<typeof bindingSchema>, accountId: string) {
    const digest = await hashPassword(material)
    writeFileSync(secrets, JSON.stringify(keys), { flag: 'wx', mode: 0o600 })
    db.exec(`CREATE TABLE octBinding(
      singleton INTEGER PRIMARY KEY CHECK(singleton=1),
      ownerId INTEGER NOT NULL REFERENCES users(id),
      username TEXT NOT NULL,
      userId TEXT NOT NULL REFERENCES user(id),
      accountId TEXT NOT NULL REFERENCES account(id),
      clientId TEXT NOT NULL REFERENCES oauthClient(clientId),
      keyDigest TEXT NOT NULL
    )`)
    db.prepare('INSERT INTO octBinding VALUES (1,?,?,?,?,?,?)').run(
      ids.ownerId,
      ids.username,
      ids.userId,
      accountId,
      ids.clientId,
      digest,
    )
    return ids
  }
  Object.assign(process.env, {
    DATABASE_URL: pathToFileURL(file).href,
    JWT_SECRET: keys.jwt,
    JWT_ISSUER: 'oct-api',
    JWT_AUDIENCE: 'oct-web',
    API_KEY_SECRET: keys.api,
    TRUST_PROXY: 'false',
    OPEN_FOOD_FACTS_USER_AGENT: 'OpenCalorieTracker/prototype',
  })
  return { db, account, binding, bind, secret: keys.auth }
}
