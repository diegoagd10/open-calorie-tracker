'use server'

import { database, now } from '../../../../_shared/database'
import { startSession } from '../../../../_shared/session-cookie'
import { parseCredentials, passwordProblem } from '../../../_shared/credentials'
import { hashPassword } from '../../../_shared/passwords'
import type { AuthResult } from '../../../_shared/result'

const createOnlyAccount = (username: string, passwordHash: string) => {
  const db = database()
  db.exec('BEGIN IMMEDIATE')
  try {
    if (db.prepare('SELECT 1 FROM users LIMIT 1').get() !== undefined) {
      db.exec('ROLLBACK')
      return undefined
    }
    const { lastInsertRowid } = db
      .prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)')
      .run(username, passwordHash, now())
    db.exec('COMMIT')
    return lastInsertRowid
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export async function register(input: unknown): Promise<AuthResult> {
  const credentials = parseCredentials(input)
  if (credentials === undefined || passwordProblem(credentials.password) !== undefined) {
    return { ok: false, status: 400 }
  }
  const userId = createOnlyAccount(credentials.username, await hashPassword(credentials.password))
  if (userId === undefined) return { ok: false, status: 409 }
  await startSession(userId)
  return { ok: true }
}
