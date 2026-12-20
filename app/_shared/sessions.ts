import { createHash, randomBytes } from 'node:crypto'
import { database, now } from './database'

export const SESSION_COOKIE = 'session'
export const SESSION_LIFETIME_SECONDS = 30 * 24 * 60 * 60

export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: '/',
} as const

export type AppState = 'setup' | 'anonymous' | 'authenticated'

const hashToken = (token: string) => createHash('sha256').update(token).digest('base64url')

export const accountExists = () =>
  database().prepare('SELECT 1 FROM users LIMIT 1').get() !== undefined

export const openSession = (userId: number | bigint) => {
  const token = randomBytes(32).toString('base64url')
  database()
    .prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .run(hashToken(token), userId, now() + SESSION_LIFETIME_SECONDS)
  return token
}

export const sessionUser = (token: string | undefined) => {
  if (token === undefined || token === '') return undefined
  const row = database()
    .prepare(
      `SELECT users.id AS id, users.username AS username FROM sessions
       JOIN users ON users.id = sessions.user_id
       WHERE sessions.token_hash = ? AND sessions.expires_at > ?`,
    )
    .get(hashToken(token), now())
  return row === undefined ? undefined : { id: Number(row.id), username: String(row.username) }
}

export const closeSession = (token: string | undefined) => {
  if (token === undefined || token === '') return
  database().prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token))
}

export const appState = (token: string | undefined): AppState => {
  if (!accountExists()) return 'setup'
  return sessionUser(token) === undefined ? 'anonymous' : 'authenticated'
}
