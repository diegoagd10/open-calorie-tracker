import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import {
  chmodSync,
  constants,
  copyFileSync,
  mkdirSync,
  mkdtempDisposableSync,
  readdirSync,
  lstatSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, isAbsolute } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { resource } from './issuer.ts'

const random = () => randomBytes(32).toString('hex')
export const temporary = process.env['OCT_PROBE_DIR']
  ? undefined
  : mkdtempDisposableSync(join(tmpdir(), 'oct-delegate-'))
const dir = z.string().parse(process.env['OCT_PROBE_DIR'] ?? temporary?.path)
assert(isAbsolute(dir))
mkdirSync(dir, { recursive: true, mode: 0o700 })
const stat = lstatSync(dir)
assert(
  stat.isDirectory() &&
    stat.uid === process.getuid?.() &&
    !(stat.mode & 0o077) &&
    !readdirSync(dir).length,
  'Use a new private OCT_PROBE_DIR',
)
const db = join(dir, 'oct.db')
const source = process.env['OCT_PROBE_DB']
if (source) {
  assert(source.startsWith('file:/'))
  copyFileSync(fileURLToPath(source), db, constants.COPYFILE_EXCL)
  chmodSync(db, 0o600)
}
const master = random()
const owner = { username: 'ana', password: source ? 'correct-horse-battery-staple' : random() }
export const identity = { email: 'ana@example.invalid', password: random() }
export async function start(init: boolean) {
  const child = fork(new URL('./server.ts', import.meta.url), init ? ['init'] : [], {
    env: {
      OCT_DATA_DIR: dir,
      OCT_MASTER_SECRET: master,
      OCT_CALLBACK: process.env['OCT_CALLBACK'],
      ...(init && {
        OCT_USERNAME: owner.username,
        OCT_PASSWORD: owner.password,
        DELEGATE_EMAIL: identity.email,
        DELEGATE_PASSWORD: identity.password,
      }),
    },
  })
  const exited = once(child, 'exit')
  const ready = await Promise.race([
    once(child, 'message'),
    exited.then(() => {
      throw new Error('Delegate exited before startup')
    }),
  ])
  const { clientId } = z.object({ clientId: z.string() }).parse(ready[0])
  return {
    clientId,
    stop: async () => {
      child.kill()
      await exited
    },
  }
}

export function snapshot() {
  const db = new DatabaseSync(join(dir, 'issuer.db'), { readOnly: true })
  try {
    const tables = [
      'user',
      'account',
      'session',
      'oauthClient',
      'oauthConsent',
      'jwks',
      'oauthRefreshToken',
    ]
    const ids = tables.map((table) => {
      const rows = db.prepare('SELECT id FROM ' + table + ' ORDER BY id').all()
      assert(rows.length > 0, 'Missing SQL rows in ' + table)
      return rows
    })
    console.log('SQLite', tables.map((t, i) => t + '=' + ids[i]?.length).join(' '))
    return JSON.stringify(ids)
  } finally {
    db.close()
  }
}

export async function legacyAccess() {
  const request = async (path: string, body?: object, token?: string) => {
    const response = await fetch(new URL('/v1/' + path, resource), {
      method: body ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(token && { authorization: 'Bearer ' + token }),
      },
      ...(body && { body: JSON.stringify(body) }),
    })
    assert(response.ok, 'OCT request failed for ' + path)
    return response.json() as Promise<unknown>
  }
  const access = z.object({ accessToken: z.string() })
  const key = z.object({ key: z.string() })
  const login = access.parse(await request('login', owner)).accessToken
  const apiKey = key.parse(
    await request('settings/api-keys', { name: 'Delegate proof', expiresIn: '30d' }, login),
  ).key
  const scoped = access.parse(await request('token', { apiKey })).accessToken
  return {
    login,
    apiKey,
    scoped,
    check: async () => {
      const keys = z.array(key).parse(await request('settings/api-keys', undefined, login))
      assert(keys.some((row) => row.key === apiKey))
    },
  }
}
