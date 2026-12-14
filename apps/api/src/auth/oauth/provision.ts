import { randomBytes } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, mkdtemp, open, realpath, rename, rm, rmdir } from 'node:fs/promises'
import { dirname, isAbsolute, join } from 'node:path'
import { eq } from 'drizzle-orm'
import { AppConfig } from '../../config/config.js'
import { issuerConfig, readerCredentials } from '../../config/oauth.js'
import { Database } from '../../db/database.js'
import { createIssuer, registerReader } from './issuer.js'
import { issuerReader } from './reader.js'
import { issuerOauthClient } from './schema.js'

const fail = (): never => {
  throw new Error('OAuth reader provisioning failed')
}
const key = () => randomBytes(32).toString('base64url')

const fileInfo = async (path: string) =>
  lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') return fail()
    return undefined
  })

const directory = async (path: string) => {
  const info = await lstat(path)
  if (
    !info.isDirectory() ||
    info.uid !== process.getuid?.() ||
    (info.mode & 0o077) !== 0 ||
    (await realpath(path)) !== path
  )
    fail()
}

const flush = async (path: string) => {
  const dir = await open(path, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW)
  try {
    await dir.sync()
  } finally {
    await dir.close()
  }
}

const read = async (path: string) => {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const info = await file.stat()
    if (
      !info.isFile() ||
      info.uid !== process.getuid?.() ||
      info.nlink !== 1 ||
      (info.mode & 0o077) !== 0 ||
      info.size > 4096
    )
      return fail()
    return readerCredentials.parse(JSON.parse(await file.readFile('utf8')))
  } finally {
    await file.close()
  }
}

const stage = async (pending: string) => {
  const parent = dirname(pending)
  const temp = await mkdtemp(join(parent, '.reader-'))
  try {
    const file = await open(join(temp, 'credentials.json'), 'wx', 0o600)
    try {
      await file.writeFile(
        JSON.stringify({ readerId: 'oct_reader_' + key(), readerSecret: key() }) + '\n',
      )
      await file.sync()
    } finally {
      await file.close()
    }
    await flush(temp)
    await rename(temp, pending)
    await flush(parent)
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}

const ensureReader = async (
  database: Database,
  file: string,
  config: ReturnType<typeof issuerConfig>,
) => {
  const ready = await fileInfo(file)
  const pending = file + '.pending'
  const path = ready ? file : join(pending, 'credentials.json')
  if (!ready) {
    if (!(await fileInfo(pending))) await stage(pending)
    await directory(pending)
    if (await fileInfo(file)) return fail()
  }
  const credentials = await read(path)
  if (!ready) {
    const installed = await database.db.query.issuerOauthClient.findFirst({
      columns: { id: true },
      where: eq(issuerOauthClient.clientId, credentials.readerId),
    })
    if (!installed) await registerReader(database, config, credentials)
  }
  const reader = issuerReader(createIssuer(database, config), { ...config, ...credentials })
  await reader.verify(database)
  if (!ready) {
    await rename(path, file)
    await flush(dirname(file))
    await rmdir(pending)
  }
}

export const provisionReader = async (env: NodeJS.ProcessEnv) => {
  try {
    const app = AppConfig.fromEnv(env)
    const config = issuerConfig(env, 'read')
    const file = env['OCT_READER_FILE']
    if (!file || !isAbsolute(file)) return fail()
    await directory(dirname(file))
    const database = await Database.connect(app.databaseUrl, app.webSecret)
    try {
      await ensureReader(database, file, config)
    } finally {
      database.close()
    }
  } catch {
    return fail()
  }
}
