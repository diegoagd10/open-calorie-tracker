import { DatabaseSync } from 'node:sqlite'

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS login_failures (
    username TEXT PRIMARY KEY,
    failures INTEGER NOT NULL,
    locked_until INTEGER NOT NULL
  );
`

let connection: DatabaseSync | undefined

const databasePath = () => {
  const url = process.env.DATABASE_URL
  if (url === undefined || !url.startsWith('file:') || url === 'file:') {
    throw new Error('DATABASE_URL must point to a SQLite file, for example file:app.sqlite')
  }
  return url.slice('file:'.length)
}

export const database = () => {
  if (connection === undefined) {
    connection = new DatabaseSync(databasePath())
    connection.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;')
    connection.exec(SCHEMA)
  }
  return connection
}

export const now = () => Math.floor(Date.now() / 1000)
