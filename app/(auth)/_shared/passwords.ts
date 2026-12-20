import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

const KEY_LENGTH = 64

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, (error, key) => (error ? reject(error) : resolve(key)))
  })

export const hashPassword = async (password: string) => {
  const salt = randomBytes(16)
  const key = await derive(password, salt)
  return `scrypt:${salt.toString('base64url')}:${key.toString('base64url')}`
}

const UNKNOWN_USER_HASH = `scrypt:${randomBytes(16).toString('base64url')}:${randomBytes(KEY_LENGTH).toString('base64url')}`

export const verifyPassword = async (password: string, stored: string | undefined) => {
  const [, salt, key] = (stored ?? UNKNOWN_USER_HASH).split(':')
  const expected = Buffer.from(key, 'base64url')
  const actual = await derive(password, Buffer.from(salt, 'base64url'))
  return stored !== undefined && timingSafeEqual(actual, expected)
}
