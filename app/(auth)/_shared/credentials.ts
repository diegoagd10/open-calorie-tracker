export const USERNAME_MAX_LENGTH = 32
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 128

export type Credentials = { username: string; password: string }

export const usernameInput = (value: string) =>
  value.replace(/[^a-zA-Z0-9]/g, '').slice(0, USERNAME_MAX_LENGTH)

export const passwordInput = (value: string) => value.slice(0, PASSWORD_MAX_LENGTH)

const isText = (value: unknown): value is string => typeof value === 'string'

export const parseCredentials = (input: unknown): Credentials | undefined => {
  if (typeof input !== 'object' || input === null) return undefined
  const { username, password } = input as Record<string, unknown>
  if (!isText(username) || !isText(password)) return undefined
  if (username === '' || username !== usernameInput(username)) return undefined
  if (password === '' || password !== passwordInput(password)) return undefined
  return { username, password }
}

export const passwordProblem = (password: string) =>
  password.length < PASSWORD_MIN_LENGTH
    ? `Password must be at least ${PASSWORD_MIN_LENGTH} characters`
    : undefined
