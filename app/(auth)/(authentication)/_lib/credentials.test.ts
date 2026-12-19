import { describe, expect, it } from 'vite-plus/test'

import { authenticate } from './credentials'

describe('authenticate', () => {
  it('returns the user without the password for valid credentials', () => {
    expect(authenticate('admin@example.com', 'admin123')).toEqual({
      email: 'admin@example.com',
      name: 'Ada Admin',
      role: 'admin',
    })
  })

  it('ignores case and surrounding spaces in the email', () => {
    expect(authenticate(' User@Example.com ', 'user123')?.role).toBe('user')
  })

  it('returns null for a wrong password or unknown email', () => {
    expect(authenticate('admin@example.com', 'wrong')).toBeNull()
    expect(authenticate('ghost@example.com', 'admin123')).toBeNull()
  })
})
