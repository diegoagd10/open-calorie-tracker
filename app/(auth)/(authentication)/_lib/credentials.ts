import type { Role } from '../../_shared/roles'

export type AuthenticatedUser = { email: string; name: string; role: Role }

type StoredUser = AuthenticatedUser & { password: string }

const users: readonly StoredUser[] = [
  { email: 'admin@example.com', password: 'admin123', name: 'Ada Admin', role: 'admin' },
  { email: 'user@example.com', password: 'user123', name: 'Uma User', role: 'user' },
]

export function authenticate(email: string, password: string): AuthenticatedUser | null {
  const match = users.find((user) => user.email === email.trim().toLowerCase())
  if (!match || match.password !== password) return null
  return { email: match.email, name: match.name, role: match.role }
}
