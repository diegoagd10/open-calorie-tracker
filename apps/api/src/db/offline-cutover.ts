import { createClient } from '@libsql/client'
import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, open, readFile, realpath, rename } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { z } from 'zod'
import { AppConfig } from '../config/config.js'
import * as schema from './schema.js'
import { assertConverted, assertReadyForCutover, migrationsFolder } from './web-cutover.js'

const preparedSchema = z.strictObject({
  id: z.uuid(),
  image: z.string().regex(/^sha256:[0-9a-f]{64}$/),
  database: z.string().regex(/^[0-9]+:[0-9]+:[0-9a-f]{64}$/),
  preparedAt: z.int().positive(),
})
const approvalSchema = z.strictObject({
  preparation: z.string().regex(/^[0-9a-f]{64}$/),
  issuedAt: z.int().positive(),
  expiresAt: z.int().positive(),
})

const stop = (): never => {
  throw new Error('Web cutover stopped')
}

const privateState = async (path: string, directory: boolean) => {
  const info = await lstat(path)
  if (info.uid !== process.getuid?.() || (info.mode & 0o077) !== 0) stop()
  if (directory ? !info.isDirectory() : !info.isFile() || info.nlink !== 1 || info.size > 4096)
    stop()
}

const receipt = async (dir: string, name: string) => {
  const file = join(dir, name)
  await privateState(file, false)
  return readFile(file)
}

const readPreparation = async (dir: string) => {
  await privateState(dir, true)
  const bytes = await receipt(dir, 'prepared.json')
  return {
    digest: createHash('sha256').update(bytes).digest('hex'),
    prepared: preparedSchema.parse(JSON.parse(bytes.toString())),
  }
}

const claim = async (state: string | undefined) => {
  if (!state || !isAbsolute(state) || (await realpath(state)) !== state) return stop()
  await privateState(state, true)
  const root = await open(state, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW)
  try {
    const pending = join(state, 'pending')
    const initial = await readPreparation(pending).catch(() => null)
    const spent = join(state, 'spent-' + (initial?.prepared.id ?? randomUUID()))
    try {
      await rename(pending, spent)
    } catch (error) {
      if (
        (error as NodeJS.ErrnoException).code === 'ENOTEMPTY' ||
        (error as NodeJS.ErrnoException).code === 'EEXIST'
      ) {
        await rename(pending, join(state, 'rejected-' + randomUUID()))
        await root.sync()
      }
      return stop()
    }
    await root.sync()
    const { prepared, digest } = await readPreparation(spent)
    if (!initial || digest !== initial.digest) return stop()
    const approval = approvalSchema.parse(
      JSON.parse((await receipt(spent, 'approval.json')).toString()),
    )
    if (approval.preparation !== digest || prepared.preparedAt > approval.issuedAt) return stop()
    return { prepared, approval }
  } finally {
    await root.close()
  }
}

const fingerprint = async (path: string) => {
  if (!isAbsolute(path) || (await realpath(path)) !== path) return stop()
  for (const suffix of ['-wal', '-journal']) {
    const journal = await lstat(path + suffix).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') return stop()
      return null
    })
    if (journal && (!journal.isFile() || journal.size > 0)) return stop()
  }
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const info = await file.stat({ bigint: true })
    if (!info.isFile() || info.nlink !== 1n) return stop()
    const hash = createHash('sha256')
    for await (const bytes of file.createReadStream({ autoClose: false })) {
      if (!Buffer.isBuffer(bytes)) return stop()
      hash.update(bytes)
    }
    return [info.dev, info.ino, hash.digest('hex')].join(':')
  } finally {
    await file.close()
  }
}

export const convertOffline = async (env: NodeJS.ProcessEnv) => {
  const { prepared, approval } = await claim(env['OCT_CUTOVER_STATE'])
  const config = AppConfig.fromEnv(env)
  if (prepared.image !== env['OCT_P14_IMAGE']) return stop()
  const path = fileURLToPath(config.databaseUrl)
  if (config.databaseUrl !== 'file:' + path) return stop()
  const confirm = async () => {
    if ((await fingerprint(path)) !== prepared.database) return stop()
    const now = Math.floor(Date.now() / 1000)
    if (approval.issuedAt > now || now >= approval.expiresAt) return stop()
  }
  await confirm()
  const client = createClient({ url: config.databaseUrl })
  try {
    const db = drizzle(client, { schema })
    await assertReadyForCutover(db, config)
    await confirm()
    await migrate(db, { migrationsFolder })
    await assertConverted(db)
  } finally {
    client.close()
  }
}
