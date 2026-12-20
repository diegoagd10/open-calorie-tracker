'use server'

import { database, now } from '../../../../_shared/database'
import { startSession } from '../../../../_shared/session-cookie'
import { parseCredentials } from '../../../_shared/credentials'
import { verifyPassword } from '../../../_shared/passwords'
import type { AuthResult } from '../../../_shared/result'

const MAX_FAILED_ATTEMPTS = 5
const LOCK_SECONDS = 15 * 60

const lockedUntil = (username: string) => {
  const row = database()
    .prepare('SELECT locked_until FROM login_failures WHERE username = ?')
    .get(username)
  return row === undefined ? 0 : Number(row.locked_until)
}

const recordFailure = (username: string) => {
  const row = database()
    .prepare(
      `INSERT INTO login_failures (username, failures, locked_until) VALUES (?, 1, 0)
       ON CONFLICT (username) DO UPDATE SET failures = failures + 1
       RETURNING failures`,
    )
    .get(username)
  if (Number(row?.failures) < MAX_FAILED_ATTEMPTS) return false
  database()
    .prepare('UPDATE login_failures SET failures = 0, locked_until = ? WHERE username = ?')
    .run(now() + LOCK_SECONDS, username)
  return true
}

export async function logIn(input: unknown): Promise<AuthResult> {
  const credentials = parseCredentials(input)
  if (credentials === undefined) return { ok: false, status: 400 }
  const { username, password } = credentials
  if (lockedUntil(username) > now()) return { ok: false, status: 423 }

  const user = database()
    .prepare('SELECT id, password_hash FROM users WHERE username = ?')
    .get(username)
  const matches = await verifyPassword(
    password,
    user === undefined ? undefined : String(user.password_hash),
  )
  if (user === undefined || !matches) {
    return { ok: false, status: recordFailure(username) ? 423 : 401 }
  }

  database().prepare('DELETE FROM login_failures WHERE username = ?').run(username)
  await startSession(Number(user.id))
  return { ok: true }
}
